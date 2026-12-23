import { describe, it, expect, vi } from 'vitest';
import { TranslationJobsService } from './translation-jobs.service.js';
import type { PlannerClaim, PlannerState } from './scan-job-planner.js';

const scope = { type: 'COLLECTION', locale: 'en' };
function state(id: string, type: string, status: string, resource: number): PlannerState {
  return {status,field:{id,sourceDigest:'current',type,key:type==='URI'?'handle':id,
    resource:{shopifyResourceId:'gid://shopify/Collection/'+resource}}};
}
function claim(fieldId: string, status: string, sourceDigest='current', id='item-'+fieldId): PlannerClaim {
  return {id,jobId:'job-'+id,fieldId,status,sourceDigest};
}
function setup(rows: PlannerState[], claims: PlannerClaim[] = []) {
  const states = vi.fn().mockResolvedValue(rows);
  const items = vi.fn().mockResolvedValue(claims);
  const resources = vi.fn(({where}: {where:{shopifyResourceId:{in:string[]};shopId:string};[key:string]:any}) => where.shopifyResourceId.in.map(gid=>({shopifyResourceId:gid,fields:[{sourceValue:'Title '+gid}]})));
  const tx = {translationState:{findMany:states},translationJobItem:{findMany:items},translationResource:{findMany:resources}};
  const db = {shop:{findUnique:vi.fn().mockResolvedValue({id:'s',sourceLocale:'it',languages:[{language:{locale:'en'}}]})},
    $transaction:vi.fn(async (fn:(client:typeof tx)=>Promise<unknown>)=>fn(tx))};
  return {service:new TranslationJobsService(db as never),db,items,states,resources};
}

describe('12P · smart availability', () => {
  it('explains 59 fields, 48 translated, 9 URI, 2 empty, no job', async () => {
    const rows = [
      ...Array.from({length:9},(_,i)=>state('uri'+i,'URI','MISSING',i+1)),
      ...Array.from({length:48},(_,i)=>state('text'+i,'TEXT','TRANSLATED',i%15+1)),
      ...Array.from({length:2},(_,i)=>state('empty'+i,'TEXT','EMPTY_SOURCE',i+1)),
    ];
    const {service,db,states,items} = setup(rows);
    const report=await service.availability('shop.myshopify.com',scope);
    expect(report.counts).toEqual({uri:9,assigned:0,translated:48,available:0,empty:2});
    expect(report.textTotal).toBe(48);
    expect(report.translatedText).toBe(48);
    expect(report.fields).toHaveLength(9);
    expect(report.fields.every(row=>row.category==='uri')).toBe(true);
    expect(report.planner.resources).toEqual({total:15,needsWork:0,assignedOnly:0,complete:15,noText:0});
    expect(db.shop.findUnique.mock.calls[0][0].where.shopifyDomain).toBe('shop.myshopify.com');
    expect(states.mock.calls[0][0].where.field).toEqual({sourceLocale:'it',deletedAt:null,
      resource:{shopId:'s',resourceType:{in:['COLLECTION']},deletedAt:null}});
    expect(items.mock.calls[0][0].where.job).toEqual({shopId:'s',targetLocale:'en'});
  });
  it('reproduces 7 resources / 42 fields / 25 translated / 10 assigned / 7 URLs / 0 new', async () => {
    const rows = Array.from({length:7},(_,i)=>[
      state('url'+i,'URI','MISSING',i+1),
      ...Array.from({length:5},(_,k)=>state('field'+(i*5+k),'TEXT',i*5+k<25?'TRANSLATED':'MISSING',i+1)),
    ]).flat();
    const claims=Array.from({length:10},(_,i)=>claim('field'+(25+i),i<4?'VALIDATED':i<7?'APPROVED':'GENERATING'));
    const {service} = setup(rows,claims);
    const report = await service.availability('shop',{...scope,group:'resources'});
    expect(report.counts).toEqual({uri:7,assigned:10,translated:25,available:0,empty:0});
    expect(report.textTotal).toBe(35);
    expect(report.planner.resources).toEqual({total:7,needsWork:0,assignedOnly:2,complete:5,noText:0});
    expect(report.planner.metrics).toMatchObject({review:4,approved:3,processing:3,duplicates:0});
    expect(report.resources[0]).toMatchObject({bucket:'assignedOnly',textTotal:5});
    const assigned=await service.availability('shop',{...scope,group:'assigned'});
    expect(assigned.fields).toHaveLength(10);
    expect(assigned.fields[0].claims[0]).toMatchObject({status:'VALIDATED',id:'item-field25',jobId:'job-item-field25'});
  });
  it('counts exact current snapshots once; exposes duplicates and links, tracks revisions of translated texts separately', async () => {
    const rows=[state('old','TEXT','OUTDATED',1),state('dup','TEXT','MISSING',1),state('live','TEXT','TRANSLATED',2),
      state('missing','TEXT','MISSING',3),state('url','URI','TRANSLATED',3),state('empty','TEXT','EMPTY_SOURCE',4)];
    const {service,items}=setup(rows,[claim('old','APPROVED','old'),claim('dup','APPROVED'),
      claim('dup','VALIDATED','current','duplicate-review'),claim('live','PUBLISHED'),claim('live','NEEDS_REVIEW','current','revision'),
      claim('missing','PUBLISHED')]);
    const report=await service.availability('shop',{...scope,group:'resources'});
    expect(report.counts).toEqual({available:2,assigned:1,uri:0,translated:2,empty:1});
    expect(report.textTotal).toBe(4);
    expect(report.translatedText).toBe(1);
    expect(report.planner.metrics).toMatchObject({approved:1,review:1,revisionOfTranslated:1,duplicates:1,publishedByAca:1});
    expect(report.planner.resources).toEqual({total:4,needsWork:2,assignedOnly:1,complete:0,noText:1});
    const dup=await service.availability('shop',{...scope,group:'duplicates'});
    expect(dup.fields).toHaveLength(1);
    expect(dup.fields[0].claims).toHaveLength(2);
    expect(dup.fields[0].stage).toBe('approved');
    const review=await service.availability('shop',{...scope,group:'review'});
    expect(review.fields.map(f=>f.id)).toEqual(['live']);
    expect(items.mock.calls[0][0].where.status.in).toContain('APPROVED');
    expect(items.mock.calls[0][0].where.status.in).not.toContain('REJECTED');
    expect(items.mock.calls[0][0].where.fieldId.in).not.toContain('url');
  });
  it('keeps targeted predicates and limits details to a page', async () => {
    const {service,states,items,resources}=setup(Array.from({length:12},(_,i)=>state('uri'+i,'URI','MISSING',14)));
    const product='gid://shopify/Product/14';
    const report=await service.availability('shop',{...scope,type:'PRODUCT',product,page:'2',group:'uri'});
    expect(report.fields).toHaveLength(2);
    expect(report.pages).toBe(2);
    expect(states.mock.calls[0][0].where.field.resource.shopifyResourceId).toBe(product);
    expect(resources.mock.calls[0][0].where.shopId).toBe('s');
    expect(items).not.toHaveBeenCalled();
  });
  it.each([{product:''},{product:'gid://shopify/Product/14'},{type:'PRODUCT',product:'14'},
    {group:'unexpected'},{locale:'it'},{locale:'de'},{page:'-1'}])('rejects invalid scope %o before reading states', async extra=>{
    const {service,db}=setup([]);
    await expect(service.availability('shop',{...scope,...extra})).rejects.toThrow();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it('12V resource filter paginates across the correct bucket, preserving global totals', async()=>{
    const rows=[state('translated','TEXT','TRANSLATED',1),state('missing','TEXT','MISSING',2),state('assigned','TEXT','MISSING',3)];
    const {service}=setup(rows,[claim('assigned','APPROVED')]);
    const newRows=await service.availability('shop',{...scope,group:'resources-needs-work'});
    expect(newRows.resources.map(row=>row.gid)).toEqual(['gid://shopify/Collection/2']);
    expect(newRows.planner.resources).toMatchObject({total:3,needsWork:1,assignedOnly:1,complete:1});
    const assigned=await service.availability('shop',{...scope,group:'resources-assigned'});
    expect(assigned.resources.map(row=>row.gid)).toEqual(['gid://shopify/Collection/3']);
    const complete=await service.availability('shop',{...scope,group:'resources-complete'});
    expect(complete.resources.map(row=>row.gid)).toEqual(['gid://shopify/Collection/1']);
  });
  it.each(['resources','resources-needs-work','all','resource-fields'])('13D.2.1 scopes %s to a single resource',async group=>{
    const gid='gid://shopify/Collection/1';
    const {service,states}=setup([state('field','TEXT','MISSING',1)]);
    const report=await service.availability('shop',{...scope,group,resource:gid});
    expect(report.resource).toBe(gid);
    expect(states.mock.calls[0][0].where).toMatchObject({targetLocale:'en',field:{sourceLocale:'it',resource:{shopId:'s',resourceType:{in:['COLLECTION']},shopifyResourceId:{in:[gid]}}}});
  });
  it.each([['METAOBJECT','Metaobject'],['METAFIELD','Metafield'],['MEDIA_IMAGE','MediaImage']])('13D.2.1 exact read-only %s supports scoped availability',async (type,kind)=>{
    const gid='gid://shopify/'+kind+'/1';
    const {service,states}=setup([]);
    await service.availability('shop',{...scope,type,group:'resources',resource:gid});
    expect(states.mock.calls[0][0].where.field.resource).toMatchObject({shopId:'s',resourceType:{in:[type]},shopifyResourceId:{in:[gid]}});
    if(type!=='METAOBJECT')await expect(service.availability('shop',{...scope,type,group:'resources'})).rejects.toThrow('Invalid availability scope');
  });
  it('12V resource detail constrains Prisma and requires an exact GID compatible with QA scope',async()=>{
    const gid='gid://shopify/Collection/1';
    const {service,states}=setup([state('field','TEXT','MISSING',1)]);
    const detail=await service.availability('shop',{...scope,group:'resource-fields',resource:gid});
    expect(detail.resource).toBe(gid);
    expect(detail.fields).toHaveLength(1);
    expect(states.mock.calls[0][0].where.field.resource.shopifyResourceId).toEqual({in:[gid]});
    for(const invalid of [{...scope,group:'resource-fields'},{...scope,group:'resource-fields',resource:'gid://shopify/Product/1'},
      {...scope,group:'resources',resource:'gid://shopify/Product/1'},{...scope,type:'PRODUCT',product:'gid://shopify/Product/1',group:'resource-fields',resource:'gid://shopify/Product/2'}]){
      await expect(service.availability('shop',invalid)).rejects.toThrow('Invalid availability scope');
    }
  });
  it('13D.2.2 reports only editorial metaobject texts as available',async()=>{
    const gid='gid://shopify/Metaobject/123';
    const rows=['title','short_description','description','seo_title','seo_description','hero_image','status','ticketing_type'].map(key=>({
      status:'MISSING',field:{id:key,sourceDigest:'current',key,type:'SINGLE_LINE_TEXT_FIELD',sourceValue:'Testo',
        resource:{shopifyResourceId:gid}}
    }));
    const {service,states}=setup(rows);
    const report=await service.availability('shop',{locale:'en',type:'METAOBJECT',resource:gid,group:'resource-fields'});
    expect(report.counts).toMatchObject({available:5,excluded:3});
    expect(report.textTotal).toBe(5);
    expect(report.fields.filter(f=>f.category==='excluded').map(f=>f.key)).toEqual(['hero_image','status','ticketing_type']);
    expect(states.mock.calls[0][0].where.field.resource).toMatchObject({shopId:'s',shopifyResourceId:{in:[gid]}});
  });

});
