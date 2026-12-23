import {BadRequestException,Injectable,NotFoundException} from '@nestjs/common';
import {PrismaService} from '../database/prisma.service.js';
import {GlossaryService} from '../glossary/glossary.service.js';
import {selectGlossaryRulesForText} from '../glossary/glossary-rule.utils.js';
import {TranslationValidatorService} from '../translation-validation/translation-validator.service.js';
import {seoAdvisorKind,seoFingerprint} from './seo-advisor-domain.js';
import {parseKeywords,primaryOverlaps,normalizeKeyword,RESOURCE_TYPES,type StrategyScope} from './seo-keyword-domain.js';
import {allowedProperty,country3,hostBase,relevantPairs,total,unfiltered,validPage,type GscFilters,type GscReportData} from './gsc-domain.js';
import type {ResourceAudit} from './seo-audit-source.service.js';
import {SAMPLE_LIMIT,TASK_LIMIT,bounded,boundedText,finding,keywordEvidence,rankFindings,readiness,type Finding,type Mode,type ResourceRef} from './seo-intelligence-domain.js';

const CONTENT=['title','name','description','short_description','body_html','body','content','meta_title','meta_description','seo_title','seo_description','title_tag','meta-title','meta-description','seo-title','seo-description','title-tag','metatitle','metadescription','seotitle','seodescription','titletag','alt','alt_text','image_alt','image_alt_text'];
const FRESH_LINK=7*86400000;
@Injectable()
export class SeoIntelligenceSource {
 constructor(private readonly db:PrismaService,private readonly glossary:GlossaryService,private readonly validator:TranslationValidatorService){}
 async shop(domain:string,scope:StrategyScope){
  const shop=await this.db.shop.findUnique({where:{shopifyDomain:domain},select:{id:true,shopifyDomain:true,status:true,sourceLocale:true,primaryDomainHost:true,aiConfiguration:{select:{reviewProvider:true,reviewModel:true}},languages:{select:{primary:true,published:true,language:{select:{locale:true}}}},markets:{select:{id:true,name:true,status:true},orderBy:{name:'asc'}}}});
  if(!shop||shop.status!=='ACTIVE')throw new NotFoundException('SEO_INTELLIGENCE_SHOP_UNAVAILABLE');
  if(!shop.languages.some(l=>l.language.locale===scope.locale)||!shop.sourceLocale)throw new BadRequestException('SEO_INTELLIGENCE_LOCALE_UNAVAILABLE');
  if(scope.marketId&&!shop.markets.some(m=>m.id===scope.marketId))throw new BadRequestException('SEO_INTELLIGENCE_MARKET_UNAVAILABLE');
  return shop;
 }
 async snapshot(domain:string,scope:StrategyScope,mode:Mode,useGsc:boolean){
  const shop=await this.shop(domain,scope),primary=scope.locale===shop.sourceLocale;
  const rows=await this.db.translationResource.findMany({where:{shopId:shop.id,deletedAt:null,resourceType:{in:[...RESOURCE_TYPES,'MEDIA_IMAGE']},fields:{some:{deletedAt:null,sourceLocale:shop.sourceLocale!,key:{in:CONTENT}}}},orderBy:[{lastSeenAt:'desc'},{id:'asc'}],take:SAMPLE_LIMIT+1,select:{
   id:true,shopifyResourceId:true,resourceType:true,fields:{where:{deletedAt:null,sourceLocale:shop.sourceLocale!,key:{in:CONTENT}},orderBy:{key:'asc'},take:CONTENT.length,select:{key:true,type:true,sourceValue:true,sourceDigest:true,states:{where:{targetLocale:scope.locale},select:{status:true,translatedValue:true,scannedAt:true},take:1}}}
  }});
  const sample=rows.slice(0,SAMPLE_LIMIT);
  const mappings=await this.db.seoKeywordMapping.findMany({where:{shopId:shop.id,locale:scope.locale,country:scope.country,marketId:scope.marketId,resourceId:{in:sample.map(r=>r.id)}},select:{resourceId:true,keywords:true,revision:true}});
  const rules=primary?[]:await this.glossary.resolveRulesForLanguagePair(domain,shop.sourceLocale!,scope.locale);
  // Only latest completed, bounded technical audit for this exact locale. No live request.
  const audits=await this.db.seoTechnicalAuditRun.findMany({where:{shopId:shop.id,locale:scope.locale,status:'COMPLETED'},orderBy:{createdAt:'desc'},take:10,select:{id:true,results:true,finishedAt:true}});
  const auditByGid=new Map<string,{auditId:string;result:ResourceAudit}>();
  for(const a of audits) if(Array.isArray(a.results))for(const v of a.results as unknown as ResourceAudit[])if(v&&typeof v.gid==='string'&&!auditByGid.has(v.gid))auditByGid.set(v.gid,{auditId:a.id,result:v});
  const host=hostBase(shop.primaryDomainHost);
  const connection=useGsc&&mode==='POST_LAUNCH'?await this.db.gscConnection.findUnique({where:{shopId:shop.id},select:{property:true,lastError:true}}):null;
  const property=connection?.property&&allowedProperty(connection.property,host)?connection.property:null;
  const country=country3(scope.country);
  const googleRuns=property&&country?await this.db.gscReport.findMany({where:{shopId:shop.id,property,status:'COMPLETED'},orderBy:{createdAt:'desc'},take:30,select:{id:true,filters:true,report:true,finishedAt:true}}):[];
  const gsc=googleRuns.find(r=>r.report&&unfiltered(r.filters as GscFilters))??null;
  const links=gsc?await this.db.gscResourceLink.findMany({where:{shopId:shop.id,locale:scope.locale,resourceId:{in:sample.map(r=>r.id)},recordedAt:{gte:new Date(Date.now()-FRESH_LINK)}},select:{resourceId:true,urls:true,recordedAt:true}}):[];
  // A URL claimed by multiple resources is ambiguous, not evidence for either.
  const owners=new Map<string,Set<string>>();
  for(const l of links)if(Array.isArray(l.urls))for(const u of l.urls)if(typeof u==='string'&&validPage(u,host,property!)){const set=owners.get(u)??new Set<string>();set.add(l.resourceId);owners.set(u,set);}
  const findings:Finding[]=[];
  const metadata=new Map<string,{ref:ResourceRef;key:string;value:string}[]>();
  const resources:ResourceRef[]=[];
  const details:Record<string,unknown>={};
  let checked=0,passed=0,translated=0,missing=0,outdated=0,unscanned=0,validationFailures=0,metadataWarnings=0,mapped=0,auditChecked=0,auditUnavailable=0,googleMatched=0;
  let oldest:string|null=null,newest:string|null=null;
  for(const r of sample){
   const ref:ResourceRef={resourceId:r.id,gid:r.shopifyResourceId,resourceType:r.resourceType,title:boundedText(r.fields.find(f=>f.key==='title'||f.key==='name')?.sourceValue,200)??boundedText(r.fields.find(f=>seoAdvisorKind(f.key)==='TITLE')?.sourceValue,200)??r.shopifyResourceId};
   resources.push(ref);const texts:string[]=[];const excerpts:any[]=[];
   for(const f of r.fields){
    // Only bounded plain text; do not treat references, JSON, markup, or empty fields as translatable/SEO failures.
    const source=boundedText(f.sourceValue,2400);if(!source)continue;
    const state=f.states[0],kind=seoAdvisorKind(f.key),value=primary?source:state?.status==='TRANSLATED'?boundedText(state.translatedValue,2400):null;
    const scanned=state?.scannedAt.toISOString();if(scanned){if(!oldest||scanned<oldest)oldest=scanned;if(!newest||scanned>newest)newest=scanned;}
    const applicable=primary?[]:selectGlossaryRulesForText(rules,source,scope.locale);
    if(excerpts.length<3)excerpts.push({key:f.key,source:bounded(source,240),target:value?bounded(value,240):null,rules:applicable.slice(0,3).map(g=>({source:bounded(g.sourceTerm,100),target:g.targetTerm?bounded(g.targetTerm,100):null,type:g.ruleType}))});
    let fieldPass=true;checked++;
    const evidence={field:f.key,sourceDigest:f.sourceDigest,source:bounded(source,240),recordedTarget:state?.translatedValue?boundedText(state.translatedValue,240):null,status:primary?'SOURCE':state?.status??'NOT_SCANNED',scannedAt:scanned??null};
    if(!primary&&!state){unscanned++;fieldPass=false;findings.push(finding(ref,'SCAN',f.key,'MEDIUM',evidence,'Esegui la scansione mirata della risorsa nella lingua selezionata.','Il campo non ha una rilevazione per questa lingua.'));}
    else if(!primary&&(state?.status==='MISSING'||state?.status==='OUTDATED'||!value)){
     if(state?.status==='OUTDATED')outdated++;else missing++;
     fieldPass=false;findings.push(finding(ref,'TRANSLATION',f.key,'HIGH',evidence,'Apri la scansione della risorsa e crea o aggiorna il lavoro; verifica in Revisione.','Traduzione mancante, non utilizzabile o da aggiornare nella rilevazione.'));
    }else if(value){
     translated++;texts.push(value);
     const result=primary?null:this.validator.validate({sourceValue:f.sourceValue,translatedValue:state!.translatedValue!,sourceLocale:shop.sourceLocale!,targetLocale:scope.locale,contentType:f.type,resourceType:r.resourceType,fieldKey:f.key,glossaryRules:applicable});
     const issues=result?.issues.filter(i=>i.severity==='ERROR'||i.severity==='WARNING')??[];
     if(issues.length){fieldPass=false;validationFailures++;findings.push(finding(ref,'VALIDATION',f.key,issues.some(i=>i.severity==='ERROR')?'HIGH':'MEDIUM',{...evidence,issues:issues.slice(0,8).map(i=>({code:i.code,severity:i.severity})),glossary:applicable.slice(0,8).map(g=>({source:bounded(g.sourceTerm,100),target:g.targetTerm?bounded(g.targetTerm,100):null,type:g.ruleType}))},'Controlla significato, struttura e glossario nella revisione guidata.','Il validatore deterministico segnala avvisi o errori sul testo registrato.'));}
     if(kind){
      if(kind==="TITLE"||kind==="DESCRIPTION"){const d=kind+":"+normalizeKeyword(value);const group=metadata.get(d)??[];group.push({ref,key:f.key,value});metadata.set(d,group);}
      const length=[...value].length;const range=kind==='TITLE'?[25,60]:kind==='DESCRIPTION'?[70,160]:[1,125];
      if(length<range[0]||length>range[1]){fieldPass=false;metadataWarnings++;findings.push(finding(ref,'METADATA',f.key,'MEDIUM',{...evidence,length,range},'Valuta una modifica nel consulente o laboratorio SEO; la soglia è indicativa.','La lunghezza del testo esce dall’intervallo editoriale indicativo.'));}
     }
    }
    if(fieldPass)passed++;
   }
   const mapping=mappings.find(m=>m.resourceId===r.id);const keywords=parseKeywords(mapping?.keywords??[],true);if(keywords.length)mapped++;
   if(r.resourceType!=='MEDIA_IMAGE'){const k=keywordEvidence(ref,keywords,texts,primary);if(k)findings.push(k);}
   details[r.id]={title:ref.title,fields:excerpts,keywords};
   const a=auditByGid.get(ref.gid);
   if(a){
    const pages=Array.isArray(a.result.pages)?a.result.pages:[];
    const valid=pages.filter(p=>p.checks?.some(c=>c.code==='INDEXABILITY'&&c.severity!=='NOT_CHECKED'));
    // Audit is by locale and may cover several market URLs. Do not assign a host/market it did not check.
    if(!valid.length)auditUnavailable++;
    else{
     auditChecked++;
     for(const p of valid)for(const c of p.checks??[])if((c.severity==='ERROR'||c.severity==='WARNING')&&c.code!=='HTTP'){
      const key=c.code;const previous=findings.find(f=>f.resourceId===r.id&&f.kind==='AUDIT'&&f.fieldKey===key);
      if(previous)continue;
      findings.push(finding(ref,'AUDIT',key,c.severity==='ERROR'?'HIGH':'MEDIUM',{auditId:a.auditId,checkedAt:a.result.checkedAt,url:p.url,code:c.code,severity:c.severity,detail:bounded(c.detail??'',200)},'Apri Audit tecnico, riesegui il controllo pubblico e verifica sul tema pubblicato.','Un audit salvato per questa lingua ha registrato un avviso o errore; non è una verifica attuale del mercato.'));
     }
    }
   }
   if(gsc&&country){
    const urls=[...owners.entries()].filter(([,ids])=>ids.size===1&&ids.has(r.id)).map(([u])=>u);
    const pairs=relevantPairs(gsc.report as unknown as GscReportData,urls,country);
    const metrics=total(pairs);
    if(metrics&&metrics.impressions>0){
     googleMatched++;const filters=gsc.filters as GscFilters;
     const e={reportId:gsc.id,period:{start:filters.start,end:filters.end},country,urls:urls.slice(0,10),metrics,rows:pairs.length,note:'Dati parziali, aggregati dalle righe query/URL/paese registrate'};
     if(metrics.impressions>=100&&metrics.ctr<0.02)findings.push(finding(ref,'GSC_CTR','','MEDIUM',e,'Valuta titoli, descrizioni e corrispondenza con l’intento. Verifica le query nel report GSC.','CTR inferiore al 2% su almeno 100 impressioni nel campione; opportunità euristica.'));
     if(metrics.impressions>=30&&metrics.position>=8&&metrics.position<=20)findings.push(finding(ref,'GSC_POSITION','','MEDIUM',e,'Esamina contenuti, keyword e posizionamento per le query rilevate.','Posizione media tra 8 e 20 su almeno 30 impressioni nel campione; nessuna garanzia di ranking.'));
    }
   }
  }
  for(const g of metadata.values()){
   const ids=[...new Set(g.map(v=>v.ref.resourceId))];if(ids.length<2)continue;
   for(const v of g) findings.push(finding(v.ref,'METADATA_DUPLICATE',v.key,'MEDIUM',{text:bounded(v.value,240),matchingResources:ids.length,otherResources:ids.filter(id=>id!==v.ref.resourceId).slice(0,8)},'Controlla se i metadati possono distinguere meglio le risorse.','Testo normalizzato identico in più risorse del campione; non prova una penalizzazione o cannibalizzazione.'));
  }
  for(const overlap of primaryOverlaps(mappings.map(m=>({resourceId:m.resourceId,keywords:parseKeywords(m.keywords,true)})))){
   for(const id of overlap.resourceIds){const ref=resources.find(r=>r.resourceId===id);if(ref)findings.push(finding(ref,'KEYWORD_OVERLAP','','LOW',{phrase:overlap.phrase,matchingResources:overlap.resourceIds.length},'Rivedi gli intenti e il mapping delle risorse nello stesso contesto.','La stessa keyword primaria è associata a più risorse; è un segnale editoriale, non cannibalizzazione confermata.'));}
  }
  const ranked=rankFindings(findings);
  const summary={resources:resources.length,checked,passed,score:readiness(checked,passed),translated,missing,outdated,unscanned,validationFailures,metadataWarnings,mapped,auditChecked,auditUnavailable,googleMatched,findings:findings.length,highPriority:findings.filter(f=>f.priority==='HIGH').length,partial:rows.length>SAMPLE_LIMIT||findings.length>TASK_LIMIT,oldest,newest,primary,
   googleStatus:!useGsc?'NOT_REQUESTED':!property?'NOT_CONNECTED':!country?'COUNTRY_UNSUPPORTED':!gsc?'NO_REPORT':googleMatched?'OBSERVED':'NO_MATCHED_DATA',googleReportId:gsc?.id??null,googleLastError:connection?.lastError??null};
  const safeFindings=ranked.slice(0,TASK_LIMIT);
  // Full evidence/digests remain local, and stale snapshots are marked by their recorded time.
  const fingerprint=seoFingerprint({scope,mode,useGsc,summary,safeFindings,resources,details});
  return {shop,summary,resources,findings:safeFindings,details,fingerprint};
 }
}
