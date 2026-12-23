import { createHash, createHmac } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { ThemeDraftTranslationService } from './theme-draft-translation.service.js';
import { TranslationValidatorService } from '../translation-validation/translation-validator.service.js';
import { selectGlossaryRulesForText } from '../glossary/glossary-rule.utils.js';
import type { ResolvedGlossaryRule } from '../glossary/glossary.types.js';

const shop = 'aca.myshopify.com', id = 'draft-1', secret = 'test-secret';
const source = 'Ceramiche vietresi';
const old = 'Vietri ceramics', replacement = 'Vietri sul Mare ceramics';
const rule: ResolvedGlossaryRule = { id:'rule', glossaryId:'g', glossaryName:'Master', sourceTerm:source,
  targetLocale:'en', targetTerm:replacement, ruleType:'PREFERRED_TRANSLATION', caseSensitive:false, notes:null, enabled:true };
const saved = { key:'title', digest:'source-digest', sourceValue:source, contentType:'TEXT', translatedValue:old,
  itemStatus:'PUBLISHED', validationPassed:true, validationIssues:[], provider:'DEEPL',
  reviewedAt:'2026-12-01T10:00:00Z', publishedAt:'2026-12-01T10:10:00Z' };
const sibling = { key:'other', digest:'other-digest' };
const digest = createHash('sha256').update(old).digest('hex');
function setup(item: Record<string,unknown> = saved, status='PARTIAL_REVIEW') {
  let draft: any = { id, shopId:'s', sourceLocale:'it',targetLocale:'en',resourceType:'ONLINE_STORE_THEME_JSON_TEMPLATE',
    resourceGid:'gid://shopify/OnlineStoreThemeJsonTemplate/collection.foo?theme_id=123',updatedAt:new Date(),status,
    selectedFields:[structuredClone(item),structuredClone(sibling)] };
  const db = { translationWorkspaceEvent:{findFirst:vi.fn().mockResolvedValue(null)}, shop:{findUnique:vi.fn().mockResolvedValue({id:'s'})},themeTranslationDraft:{
    findFirst:vi.fn(async()=>structuredClone(draft)),
    updateMany:vi.fn(async({data}:any)=>{draft={...draft,...data,updatedAt:new Date(Date.now()+1)};return {count:1};}),
  }};
  const glossary = {resolveRulesForText:vi.fn().mockResolvedValue([rule])};
  const providers = {getProvider:vi.fn()};
  const service=new ThemeDraftTranslationService(db as any,{get:()=>secret} as any,providers as any,new TranslationValidatorService(),glossary as any);
  const sign=(kind:string,payload:unknown)=>{const timestamp=String(Date.now());return [timestamp,
    createHmac('sha256',secret).update(`${timestamp}\n${shop}\n${JSON.stringify({draftId:id,[kind]:payload})}`).digest('hex')] as const;};
  return {service,db,glossary,providers,sign,current:()=>draft,field:()=>draft.selectedFields[0]};
}
describe('12O manual theme revisions',()=>{
  it('checks current rules without writes or a provider call; old exact translation fails',async()=>{
    const x=setup();
    const result:any=await x.service.review(shop,id,'title','CHECK');
    expect(result.validation.passed).toBe(false);
    expect(result.rules[0].targetTerm).toBe(replacement);
    expect(result.status).toBe('PUBLISHED');
    expect(x.db.themeTranslationDraft.updateMany).not.toHaveBeenCalled();
    expect(x.providers.getProvider).not.toHaveBeenCalled();
    const pass:any=await x.service.review(shop,id,'title','CHECK',replacement);
    expect(pass.validation.passed).toBe(true);
  });
  it('distinguishes an exact singular from the plural and preserves longest protected HTML phrase',async()=>{
    const sourceValue='<p>Le ceramiche vietresi sono realizzate a <strong>Vietri sul Mare</strong>.</p>';
    const candidate='<p>Vietri sul Mare ceramics are made in <strong>Vietri sul Mare</strong>.</p>';
    const singular={...rule,id:'singular',sourceTerm:'ceramica vietrese'};
    const place={...rule,id:'place',sourceTerm:'Vietri',targetTerm:'Vietri sul Mare, Italy'};
    const protectedPlace:ResolvedGlossaryRule={...rule,id:'protected',sourceTerm:'Vietri sul Mare',targetLocale:'*',targetTerm:null,ruleType:'DO_NOT_TRANSLATE'};
    expect(selectGlossaryRulesForText([singular,place,protectedPlace],sourceValue,'en').map(r=>r.id)).toEqual(['protected']);
    const x=setup({...saved,contentType:'HTML',sourceValue,translatedValue:'<p>Vietri ceramics are made in <strong>Vietri sul Mare</strong>.</p>'});
    x.glossary.resolveRulesForText.mockResolvedValue(selectGlossaryRulesForText([rule,singular,place,protectedPlace],sourceValue,'en'));
    const bad:any=await x.service.review(shop,id,'title','CHECK');
    expect(bad.validation.passed).toBe(false);
    const good:any=await x.service.review(shop,id,'title','CHECK',candidate);
    expect(good.validation.passed).toBe(true);
    expect(good.rules.map((r:any)=>r.sourceTerm)).toEqual(expect.arrayContaining(['Vietri sul Mare',source]));
  });
  it('reopens a discarded theme proposal only after fresh signed proof, preserving note and sibling',async()=>{
    const x=setup({...saved,itemStatus:'DISCARDED',publishedAt:undefined,discardNote:'QA note',reviewRevision:'discarded'});
    const proof={kind:'THEME',workId:id,field:'title',gid:x.current().resourceGid,key:'title',digest:saved.digest,sourceValue:source,sourceLocale:'it',targetLocale:'en',targetDigest:null,targetOutdated:false,revision:'discarded'};
    const stamp=String(Date.now()),previous=process.env.SHOPIFY_API_SECRET;
    process.env.SHOPIFY_API_SECRET=secret;
    const sig=createHmac('sha256',secret).update(`reopen-discarded
${stamp}
${shop}
${JSON.stringify(proof)}`).digest('hex');
    try{
      await expect(x.service.review(shop,id,'title','REOPEN_DISCARDED',undefined,'discarded',undefined,'qa',undefined,proof,stamp,'0'.repeat(64))).rejects.toBeInstanceOf(ForbiddenException);
      await x.service.review(shop,id,'title','REOPEN_DISCARDED',undefined,'discarded',undefined,'qa',undefined,proof,stamp,sig);
      expect(x.field()).toMatchObject({itemStatus:'NEEDS_REVIEW',translatedValue:old,discardHistory:[{value:old,note:'QA note',status:'DISCARDED',actorId:'qa'}]});
      expect(x.field().reviewRevision).not.toBe('discarded');
      expect(x.current().selectedFields[1]).toEqual(sibling);
      expect(x.providers.getProvider).not.toHaveBeenCalled();
      await x.service.review(shop,id,'title','APPROVE',replacement,x.field().reviewRevision,undefined,'qa','New note');
      expect(x.field()).toMatchObject({itemStatus:'APPROVED',reviewNote:'New note'});
    }finally{if(previous===undefined)delete process.env.SHOPIFY_API_SECRET;else process.env.SHOPIFY_API_SECRET=previous;}
  });
  it('refreshes genuinely changed approved source with signed proof while keeping prior approval and AI historical',async()=>{
    const previous=process.env.SHOPIFY_API_SECRET;process.env.SHOPIFY_API_SECRET=secret;
    try{
      const report={revision:'r1',reviewedAt:'2026-12-23T09:00:00Z',issues:[]};
      const x=setup({...saved,itemStatus:'APPROVED',publishedAt:undefined,reviewRevision:'r1',aiReview:report});
      const proof={kind:'THEME',workId:id,field:'title',gid:x.current().resourceGid,key:'title',originalDigest:saved.digest,digest:'new-digest',originalSourceValue:source,sourceValue:'Ceramiche della Costiera',sourceLocale:'it',targetLocale:'en',targetDigest:null,targetOutdated:false,revision:'r1'};
      const timestamp=String(Date.now()),signature=createHmac('sha256',secret).update(`reopen-discarded\n${timestamp}\n${shop}\n${JSON.stringify(proof)}`).digest('hex');
      await expect(x.service.review(shop,id,'title','REOPEN',undefined,'r1',undefined,'qa',undefined,proof,timestamp,'f'.repeat(64))).rejects.toBeInstanceOf(ForbiddenException);
      const result=await x.service.review(shop,id,'title','REOPEN',undefined,'r1',undefined,'qa',undefined,proof,timestamp,signature);
      expect(result).toMatchObject({sourceChanged:true,published:false});
      expect(x.field()).toMatchObject({sourceValue:proof.sourceValue,digest:proof.digest,itemStatus:'NEEDS_REVIEW',translatedValue:old,sourceChangedOnReopen:true,aiReview:report,
        revisionHistory:[{sourceValue:source,value:old,sourceChanged:true,aiReview:report}]});
      expect(x.field().validationPassed).toBeUndefined();
      expect(x.field().reviewRevision).not.toBe(report.revision);
      await expect(x.service.review(shop,id,'title','CANCEL_REVISION',undefined,x.field().reviewRevision)).rejects.toBeInstanceOf(ConflictException);
      expect(x.providers.getProvider).not.toHaveBeenCalled();
    }finally{if(previous===undefined)delete process.env.SHOPIFY_API_SECRET;else process.env.SHOPIFY_API_SECRET=previous;}
  });
  it('keeps the paid report current when reopening identical text; preserves old observations as history after editing',async()=>{
    const report={revision:'r1',reviewedAt:'2026-12-23T09:00:00Z',issues:[{code:'STYLE',message:'Osservazione salvata'}]};
    const x=setup({...saved,reviewRevision:'r1',aiReview:report} as any);
    await x.service.review(shop,id,'title','REOPEN',undefined,'r1');
    expect(x.field().aiReview).toEqual({...report,revision:x.field().reviewRevision});
    await x.service.review(shop,id,'title','APPROVE',replacement,x.field().reviewRevision);
    expect(x.field().aiReview).toMatchObject({reviewedAt:report.reviewedAt,issues:report.issues});
    expect(x.field().aiReview.revision).not.toBe(x.field().reviewRevision);
    expect(x.providers.getProvider).not.toHaveBeenCalled();
  });
  it('reopens only the selected published field, keeps history and expected live value',async()=>{
    const x=setup();await x.service.review(shop,id,'title','REOPEN');
    expect(x.field()).toMatchObject({itemStatus:'NEEDS_REVIEW',expectedTargetDigest:digest,reviewRevision:expect.any(String),
      revisionHistory:[{status:'PUBLISHED',value:old,publishedAt:saved.publishedAt}]});
    expect(x.field().publishedAt).toBeUndefined();expect(x.field().validationPassed).toBeUndefined();
    expect(x.current().selectedFields[1]).toEqual(sibling);
    expect(x.current().status).toBe('PARTIAL_REVIEW');
    expect(x.providers.getProvider).not.toHaveBeenCalled();
  });
  it('requires the current review revision and rejects a glossary violation, then saves a corrected value',async()=>{
    const x=setup();await x.service.review(shop,id,'title','REOPEN');
    const revision=x.field().reviewRevision;
    await expect(x.service.review(shop,id,'title','APPROVE',replacement,'stale')).rejects.toBeInstanceOf(ConflictException);
    await expect(x.service.review(shop,id,'title','APPROVE',old,revision)).rejects.toBeInstanceOf(BadRequestException);
    expect(x.field().itemStatus).toBe('NEEDS_REVIEW');
    await x.service.review(shop,id,'title','APPROVE',replacement,revision);
    expect(x.field()).toMatchObject({itemStatus:'APPROVED',translatedValue:replacement,provider:'MANUAL',expectedTargetDigest:digest,validationPassed:true});
    expect(x.field().publishedAt).toBeUndefined();
  });
  it('restores previous saved version on cancellation but does not publish',async()=>{
    const x=setup();await x.service.review(shop,id,'title','REOPEN');
    await x.service.review(shop,id,'title','CANCEL_REVISION',undefined,x.field().reviewRevision);
    expect(x.field()).toMatchObject(saved);
    expect(x.field().expectedTargetDigest).toBeUndefined();
    expect(x.field().revisionHistory).toHaveLength(1);
  });
  it('claims only the current approved text, blocks local mutation and uncertain repeated writes, then reconciles receipt',async()=>{
    const x=setup();await x.service.review(shop,id,'title','REOPEN');
    await x.service.review(shop,id,'title','APPROVE',replacement,x.field().reviewRevision);
    const claim={key:'title',digest:saved.digest,value:replacement,revision:x.field().reviewRevision,expectedTargetDigest:digest,alreadyCurrent:false};
    await expect(x.service.claimPublication(shop,id,claim,...x.sign('receipt',claim))).rejects.toBeInstanceOf(ForbiddenException);
    const result=await x.service.claimPublication(shop,id,claim,...x.sign('claim',claim));
    expect(x.current().status).toBe('PUBLISHING');
    await expect(x.service.review(shop,id,'title','REOPEN',undefined,x.field().reviewRevision)).rejects.toBeInstanceOf(ConflictException);
    await expect(x.service.claimPublication(shop,id,claim,...x.sign('claim',claim))).rejects.toBeInstanceOf(ConflictException);
    const reconcile={...claim,alreadyCurrent:true};
    expect(await x.service.claimPublication(shop,id,reconcile,...x.sign('claim',reconcile))).toEqual({token:result.token,reconciliationOnly:true});
    const receipt={key:'title',digest:saved.digest,value:replacement,resourceGid:x.current().resourceGid,locale:'en',token:result.token};
    const bad={...receipt,token:'stale'};
    await expect(x.service.recordPublication(shop,id,bad,...x.sign('receipt',bad))).rejects.toBeInstanceOf(ConflictException);
    await x.service.recordPublication(shop,id,receipt,...x.sign('receipt',receipt));
    expect(x.field()).toMatchObject({itemStatus:'PUBLISHED',translatedValue:replacement,revisionHistory:[{value:old,status:'PUBLISHED'}]});
    expect(x.field().publicationClaim).toBeUndefined();expect(x.field().expectedTargetDigest).toBeUndefined();
    expect(x.current().status).toBe('PARTIAL_REVIEW');
  });
  it('blocks publishing a historical approval when current glossary fails',async()=>{
    const x=setup({...saved,itemStatus:'APPROVED',publishedAt:undefined});
    const claim={key:'title',digest:saved.digest,value:old,revision:null,expectedTargetDigest:null,alreadyCurrent:false};
    await expect(x.service.claimPublication(shop,id,claim,...x.sign('claim',claim))).rejects.toBeInstanceOf(BadRequestException);
    expect(x.db.themeTranslationDraft.updateMany).not.toHaveBeenCalled();
  });
  it('reopens an approved field without allowing overwrite of unrelated live translations',async()=>{
    const x=setup({...saved,itemStatus:'APPROVED',publishedAt:undefined});
    await x.service.review(shop,id,'title','REOPEN');
    expect(x.field().expectedTargetDigest).toBeUndefined();
    expect(x.field().revisionHistory[0].status).toBe('APPROVED');
  });
  it('uses optimistic concurrency and rejects missing saved source',async()=>{
    const x=setup();x.db.themeTranslationDraft.updateMany.mockResolvedValueOnce({count:0});
    await expect(x.service.review(shop,id,'title','REOPEN')).rejects.toBeInstanceOf(ConflictException);
    const missing=setup({...saved,sourceValue:undefined});
    await expect(missing.service.review(shop,id,'title','REOPEN')).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('12R theme manual exceptions',()=>{
  it('requires explicit approval then safely permits manual publication claim for unchanged exception',async()=>{
    const x=setup();
    await x.service.review(shop,id,'title','REOPEN');
    const revision=x.field().reviewRevision;
    const checked:any=await x.service.review(shop,id,'title','CHECK',old,revision,undefined,'user-1');
    const p=checked.validation.guidance;
    expect(p.groups[0].missingCount).toBe(1);
    const exceptions={snapshot:p.snapshot,decisions:[{groupId:p.groups[0].id,all:true,reason:'Artistic denomination'}]};
    await expect(x.service.review(shop,id,'title','APPROVE',old+' edited',revision,exceptions,'user-1')).rejects.toBeInstanceOf(ConflictException);
    await x.service.review(shop,id,'title','APPROVE',old,revision,exceptions,'user-1');
    expect(x.field()).toMatchObject({itemStatus:'APPROVED',translatedValue:old,validationPassed:true});
    expect(x.field().validationIssues).toContainEqual(expect.objectContaining({code:'GLOSSARY_MANUAL_EXCEPTION'}));
    expect(x.field().publishedAt).toBeUndefined();
    const claim={key:'title',digest:saved.digest,value:old,revision:x.field().reviewRevision,expectedTargetDigest:digest,alreadyCurrent:false};
    x.glossary.resolveRulesForText.mockResolvedValueOnce([{...rule,notes:'Updated rule'}]);
    await expect(x.service.claimPublication(shop,id,claim,...x.sign('claim',claim))).rejects.toBeInstanceOf(ConflictException);
    expect(await x.service.claimPublication(shop,id,claim,...x.sign('claim',claim))).toMatchObject({reconciliationOnly:false});
    expect(x.providers.getProvider).not.toHaveBeenCalled();
  });
});
