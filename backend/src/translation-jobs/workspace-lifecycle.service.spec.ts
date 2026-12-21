import { describe, expect, it, vi } from 'vitest';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service.js';
const auth={shopDomain:'test.myshopify.com',destination:'https://test.myshopify.com',userId:'actor'};
const at=new Date('2026-12-21T12:00:00Z');
const standard={id:'work-1',status:'COMPLETED',targetLocale:'en'};
const proposal={id:'item-1',status:'VALIDATED',approvedAt:null,publishedAt:null,aiReviewErrorMessage:null,updatedAt:at};
const theme={id:'work-1',status:'PARTIAL_REVIEW',targetLocale:'en',updatedAt:at,selectedFields:[
  {key:'title',digest:'abc',itemStatus:'NEEDS_REVIEW',sourceValue:'Ciao',translatedValue:'Hello',validationPassed:true},
  {key:'body',itemStatus:'APPROVED',translatedValue:'Keep'},
  {key:'seo',itemStatus:'PUBLISHED',translatedValue:'Keep published',publishedAt:at.toISOString()},
]};
const setup=()=>{
  const tx={
    $queryRaw:vi.fn().mockResolvedValue([{locked:1}]),
    translationJob:{findFirst:vi.fn().mockResolvedValue(standard)},
    translationJobItem:{findFirst:vi.fn().mockResolvedValue(proposal),updateMany:vi.fn().mockResolvedValue({count:1}),groupBy:vi.fn().mockResolvedValue([{jobId:'work-1',status:'VALIDATED',_count:{_all:2}}])},
    themeTranslationDraft:{findFirst:vi.fn().mockResolvedValue(theme),updateMany:vi.fn().mockResolvedValue({count:1})},
    translationWorkspaceEvent:{findFirst:vi.fn().mockResolvedValue(null),findMany:vi.fn().mockResolvedValueOnce([{kind:'STANDARD',workId:'work-1',action:'ARCHIVE'},{kind:'THEME',workId:'work-2',action:'RESTORE'}]).mockResolvedValue([]),create:vi.fn().mockResolvedValue({id:1})},
  };
  const prisma={...tx,shop:{findUnique:vi.fn().mockResolvedValue({id:'shop-1'})},$transaction:vi.fn(async (value:any)=>typeof value==='function'?value(tx):Promise.all(value))};
  return {tx,prisma,service:new WorkspaceLifecycleService(prisma as any)};
};
const action=(action:string,extra:Record<string,unknown>={})=>({kind:'STANDARD',workId:'work-1',action,...extra});
describe('workspace lifecycle',()=>{
  it('scopes archive and records actor without mutating translations',async()=>{
    const {service,tx,prisma}=setup();
    expect(await service.act(auth,action('ARCHIVE'))).toMatchObject({changed:true});
    expect(prisma.shop.findUnique).toHaveBeenCalledWith({where:{shopifyDomain:auth.shopDomain},select:{id:true}});
    expect(tx.translationJob.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{id:'work-1',shopId:'shop-1'}}));
    expect(tx.translationWorkspaceEvent.create).toHaveBeenCalledWith({data:expect.objectContaining({shopId:'shop-1',actorId:'actor',action:'ARCHIVE'})});
    expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
    expect(tx.themeTranslationDraft.updateMany).not.toHaveBeenCalled();
  });
  it('duplicates are idempotent and restoration appends a fresh decision',async()=>{
    const {tx,service}=setup();
    tx.translationWorkspaceEvent.findFirst.mockResolvedValue({action:'ARCHIVE'});
    expect(await service.act(auth,action('ARCHIVE'))).toEqual({changed:false});
    expect(tx.translationWorkspaceEvent.create).not.toHaveBeenCalled();
    expect(await service.act(auth,action('RESTORE'))).toMatchObject({changed:true});
    expect(tx.translationWorkspaceEvent.create).toHaveBeenCalledWith({data:expect.objectContaining({action:'RESTORE'})});
  });
  it('rejects invalid input, foreign work and active archive',async()=>{
    const {tx,service}=setup();
    await expect(service.act(auth,action('DELETE'))).rejects.toThrow('Invalid workspace action');
    tx.translationJob.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({...standard,status:'RUNNING'});
    await expect(service.act(auth,action('ARCHIVE'))).rejects.toThrow('Work not found');
    await expect(service.act(auth,action('ARCHIVE'))).rejects.toThrow('Work is still running');
    expect(tx.translationWorkspaceEvent.create).not.toHaveBeenCalled();
  });
  it('discards a standard proposal atomically and preserves generated text',async()=>{
    const {tx,service}=setup();
    await service.act(auth,action('DISCARD',{field:'item-1',note:'  redo  '}));
    const query=tx.translationJobItem.updateMany.mock.calls[0][0];
    expect(query.where).toMatchObject({jobId:'work-1',job:{shopId:'shop-1'},updatedAt:at,approvedAt:null,publishedAt:null});
    expect(query.data).toMatchObject({status:'REJECTED',humanReviewNote:'redo'});
    for(const field of ['translatedValue','sourceDigest','sourceValue','publishedAt','approvedAt']) expect(query.data).not.toHaveProperty(field);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(tx.translationWorkspaceEvent.create).toHaveBeenCalledWith({data:expect.objectContaining({action:'DISCARD',field:'item-1'})});
  });
  it.each([{status:'APPROVED'},{status:'PUBLISHED'},{approvedAt:at},{publishedAt:at},{aiReviewErrorMessage:'AI_REVIEW_IN_PROGRESS'}])('protects proposal %j',async patch=>{
    const {tx,service}=setup(); tx.translationJobItem.findFirst.mockResolvedValue({...proposal,...patch});
    await expect(service.act(auth,action('DISCARD',{field:'item-1'}))).rejects.toThrow('Only unapproved');
    expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
    expect(tx.translationWorkspaceEvent.create).not.toHaveBeenCalled();
  });
  it('CAS failure prevents a discard audit',async()=>{
    const {tx,service}=setup(); tx.translationJobItem.updateMany.mockResolvedValue({count:0});
    await expect(service.act(auth,action('DISCARD',{field:'item-1'}))).rejects.toThrow('Proposal changed');
    expect(tx.translationWorkspaceEvent.create).not.toHaveBeenCalled();
  });
  it('theme discard preserves text and approved/published siblings',async()=>{
    const {tx,service}=setup();
    await service.act(auth,action('DISCARD',{kind:'THEME',field:'title'}));
    const {where,data}=tx.themeTranslationDraft.updateMany.mock.calls[0][0];
    expect(where).toMatchObject({shopId:'shop-1',updatedAt:at});
    expect(data.selectedFields[0]).toMatchObject({...theme.selectedFields[0],itemStatus:'DISCARDED'});
    expect(data.selectedFields.slice(1)).toEqual(theme.selectedFields.slice(1));
    expect(data.status).toBe('NEEDS_REVIEW');
  });
  it.each(['body','seo'])('blocks discarding protected theme field %s',async field=>{
    const {tx,service}=setup();
    await expect(service.act(auth,action('DISCARD',{kind:'THEME',field}))).rejects.toThrow('Only unapproved');
    expect(tx.themeTranslationDraft.updateMany).not.toHaveBeenCalled();
  });
  it('blocks discard during theme generation and when CAS fails',async()=>{
    const {tx,service}=setup();
    tx.themeTranslationDraft.findFirst.mockResolvedValueOnce(theme).mockResolvedValueOnce({...theme,status:'TRANSLATING'});
    await expect(service.act(auth,action('DISCARD',{kind:'THEME',field:'title'}))).rejects.toThrow('being translated');
    tx.themeTranslationDraft.updateMany.mockResolvedValue({count:0});
    await expect(service.act(auth,action('DISCARD',{kind:'THEME',field:'title'}))).rejects.toThrow('Draft changed');
    expect(tx.translationWorkspaceEvent.create).not.toHaveBeenCalled();
  });
  it('returns only current archive states, shop-scoped counts and 50 audit records',async()=>{
    const {tx,service}=setup();
    expect(await service.list(auth.shopDomain)).toEqual({archived:[{kind:'STANDARD',workId:'work-1',action:'ARCHIVE'}],events:[],counts:{'work-1':{VALIDATED:2}}});
    expect(tx.translationWorkspaceEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{shopId:'shop-1',action:{in:['ARCHIVE','RESTORE']}},distinct:['kind','workId'],orderBy:{id:'desc'}}));
    expect(tx.translationWorkspaceEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{shopId:'shop-1'},take:50}));
    expect(tx.translationJobItem.groupBy).toHaveBeenCalledWith(expect.objectContaining({where:{job:{shopId:'shop-1'}}}));
  });
});
