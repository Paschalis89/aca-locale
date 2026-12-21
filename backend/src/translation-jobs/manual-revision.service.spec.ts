import { describe, expect, it, vi } from 'vitest';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service.js';
import { createHash } from 'node:crypto';
const date=new Date('2026-12-21T12:00:00Z');
const auth={shopDomain:'test.myshopify.com',destination:'https://test.myshopify.com',userId:'actor'};
function setup(status='APPROVED'){
 const item={id:'old',jobId:'job',fieldId:'field',status,approvedAt:date,approvedValue:'Old EN',publishedAt:status==='PUBLISHED'?date:null,updatedAt:date,sourceDigest:'d',sourceValue:'IT',field:{sourceDigest:'d',sourceLocale:'it',type:'TEXT',resource:{shopId:'shop'}},publicationDecision:null};
 const tx={
   $queryRaw:vi.fn().mockResolvedValue([{locked:1}]),
   translationJob:{findFirst:vi.fn().mockResolvedValue({id:'job',shopId:'shop',status:'COMPLETED',sourceLocale:'it',targetLocale:'en'}),create:vi.fn().mockResolvedValue({id:'newjob',items:[{id:'newitem'}]})},
   translationJobItem:{findFirst:vi.fn().mockResolvedValueOnce(item).mockResolvedValue(null),updateMany:vi.fn().mockResolvedValue({count:1})},
   translationState:{findUnique:vi.fn().mockResolvedValue({status:'TRANSLATED',translatedValue:'Old EN'})},
   automationPolicy:{findUnique:vi.fn().mockResolvedValue({enabled:false,autoApprove:false,autoPublish:false})},
   shopSettings:{findUnique:vi.fn().mockResolvedValue({requireHumanReview:true})},
   translationWorkspaceEvent:{create:vi.fn().mockResolvedValue({id:1})}
 };
 const prisma={shop:{findUnique:vi.fn().mockResolvedValue({id:'shop'})},$transaction:vi.fn(async fn=>fn(tx))};
 const service=new WorkspaceLifecycleService(prisma as any);
 const run=()=>service.act(auth,{kind:'STANDARD',action:'REVISE',field:'old',workId:'job'});
 return {tx,item,run};
}
describe('manual revision',()=>{
 it('revokes an unpublished approval without erasing its approved text or timestamp',async()=>{
   const {tx,run}=setup(); expect(await run()).toEqual({changed:true,jobId:'newjob',itemId:'newitem'});
   expect(tx.translationJobItem.updateMany).toHaveBeenCalledWith({where:expect.objectContaining({id:'old',status:'APPROVED',publishedAt:null,updatedAt:date}),data:{status:'REJECTED'}});
   expect(tx.translationJob.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:'COMPLETED',origin:'MANUAL',items:{create:expect.objectContaining({status:'NEEDS_REVIEW',translatedValue:'Old EN',regeneratedFromItemId:'old'})}})}));
   const data=tx.translationWorkspaceEvent.create.mock.calls[0][0].data;
   expect(data).toMatchObject({shopId:'shop',workId:'newjob',field:'newitem',action:'REVISE',actorId:'actor'});
   expect(JSON.parse(data.note)).toEqual({previousJobId:'job',previousItemId:'old',previousStatus:'APPROVED',expectedTargetDigest:createHash('sha256').update('Old EN').digest('hex')});
 });
 it('never mutates a published item, creates new local proposal',async()=>{
   const {tx,run}=setup('PUBLISHED'); await run();
   expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
   expect(tx.translationJob.create).toHaveBeenCalledOnce();
 });
 it('blocks if recorded published text changed',async()=>{
   const {tx,run}=setup('PUBLISHED');tx.translationState.findUnique.mockResolvedValue({status:'TRANSLATED',translatedValue:'Newer'});
   await expect(run()).rejects.toThrow('no longer the recorded');expect(tx.translationJob.create).not.toHaveBeenCalled();
 });
 it('blocks if another proposal exists',async()=>{
   const {tx,run}=setup();tx.translationJobItem.findFirst.mockResolvedValue({id:'other'});
   await expect(run()).rejects.toThrow('Another current proposal');expect(tx.translationJobItem.updateMany).not.toHaveBeenCalled();
 });
 it('blocks active publication and automation',async()=>{
   const {tx,item,run}=setup();(item as any).publicationDecision={decision:'IN_PROGRESS'};
   await expect(run()).rejects.toThrow('idle approved');
   const b=setup();b.tx.automationPolicy.findUnique.mockResolvedValue({enabled:true,autoApprove:false,autoPublish:false});
   await expect(b.run()).rejects.toThrow('Disable automation');expect(b.tx.translationJob.create).not.toHaveBeenCalled();
 });
 it('blocks stale source and optimistic conflict',async()=>{
   const a=setup();a.item.field.sourceDigest='changed';await expect(a.run()).rejects.toThrow('Source changed');
   const b=setup();b.tx.translationJobItem.updateMany.mockResolvedValue({count:0});await expect(b.run()).rejects.toThrow('Proposal changed');expect(b.tx.translationJob.create).not.toHaveBeenCalled();
 });
});
