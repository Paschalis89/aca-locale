import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {publicationSnapshot,inspectPublicationTarget} from '../../app/lib/publication-preflight.server.ts';
import {batchEligible,validPublicationBatch,needsPublicationAttention} from '../../app/lib/publication-studio-domain.ts';
import {currentWorkspacePage} from '../../app/lib/workspace-navigation-domain.ts';

const row={id:'a',kind:'STANDARD',workId:'job',field:'title',resourceId:'gid://shopify/Article/1',locale:'en',status:'APPROVED'};
test('12Z: exact global destination, max 10, duplicate and uncertain guard',()=>{
  assert.equal(batchEligible(row),true);
  assert.equal(batchEligible({...row,status:'PUBLISHED'}),false);
  assert.equal(batchEligible({...row,blocked:true}),false);
  assert.equal(batchEligible(row,{state:'UNCERTAIN'}),false);
  assert.equal(validPublicationBatch([row,{...row,id:'another'}]),false);
  assert.equal(validPublicationBatch([row,{...row,id:'another',locale:'fr'}]),true);
  assert.equal(validPublicationBatch(Array.from({length:11},(_,i)=>({...row,id:String(i),field:String(i)}))),false);
  assert.equal(needsPublicationAttention({state:'ATTENTION'}),true);
  assert.equal(needsPublicationAttention({state:'VERIFIED'}),false);
  assert.equal(currentWorkspacePage('review','PUBLICATION_ATTENTION'),'publish');
});
const live={key:'title',locale:'en',value:'Approved value',outdated:false,market:null};
test('12Z: target checks distinguish absent, current, outdated, market override and ambiguous',()=>{
  const analyze=rows=>inspectPublicationTarget(rows,'title','en','Approved value');
  assert.deepEqual(analyze([]),{ok:true,target:null,alreadyCurrent:false,conflicts:false});
  assert.equal(analyze([{...live,market:{id:'gid://shopify/Market/1'}}]).target,null);
  assert.equal(analyze([live]).alreadyCurrent,true);
  assert.equal(analyze([{...live,value:'Other'}]).conflicts,true);
  assert.equal(analyze([{...live,value:'Other',outdated:true}]).conflicts,false);
  assert.equal(analyze([live,live]).ok,false);
  assert.equal(analyze([{...live,outdated:undefined}]).ok,false);
  assert.equal(analyze(undefined).ok,false);
  const a=publicationSnapshot(['job','item','value'],null);
  assert.notEqual(a,publicationSnapshot(['job','item','value'],{value:'Different',outdated:true}));
  assert.notEqual(a,publicationSnapshot(['job','item','changed'],null));
});

const path='app/routes/api.shopify.translation-jobs.$jobId.items.$itemId.publish.ts';
const routeSource=readFileSync(path,'utf8');
const lib=name=>JSON.stringify(new URL('../../app/lib/'+name+'.ts',import.meta.url).href);
const code=ts.transpileModule(routeSource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
  .replace(/from "\.\.\/lib\/([^"]+)"/g,(_,name)=>'from '+lib(name))
  .replace(/import\s*\{\s*authenticate\s*,?\s*\}\s*from "\.\.\/shopify.server";/,'const authenticate={admin:async()=>({admin:globalThis.__publicationQaAdmin})};');
const {action}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
function fixture(){
  const originalFetch=globalThis.fetch;
  const calls=[];
  const job={id:'job',sourceLocale:'it',targetLocale:'en',items:[{id:'item',status:'APPROVED',sourceValue:'Original',sourceDigest:'digest',approvedValue:'Approved value',field:{key:'title',resource:{shopifyResourceId:row.resourceId}}}]};
  const source={key:'title',locale:'it',value:'Original',digest:'digest'};
  let target=[];let mismatch=false;
  globalThis.fetch=async(url,options)=>{
    if(url.includes('/publication/prepare?manualStudio=true')){
      calls.push('prepare');
      return Response.json({alreadyPublished:false,value:job.items[0].approvedValue,sourceDigest:job.items[0].sourceDigest});
    }
    if(url.endsWith('/publication/confirm')){
      calls.push('confirm');
      assert.deepEqual(JSON.parse(options.body),{value:'Approved value',sourceDigest:'digest',publicationActor:calls.includes('mutation')?'MANUAL':'RECONCILED'});
      return Response.json({...job.items[0],status:'PUBLISHED'});
    }
    calls.push('lookup');return Response.json(job);
  };
  globalThis.__publicationQaAdmin={graphql:async(query)=>{
    if(query.includes('mutation')){
      calls.push('mutation');target=mismatch?[{...live,value:'wrong'}]:[live];
      return Response.json({data:{translationsRegister:{userErrors:[],translations:[live]}}});
    }
    if(query.includes('AcaLocaleVerifyPublication'))calls.push('readback');else calls.push('source');
    return Response.json({data:{translatableResource:{resourceId:row.resourceId,translatableContent:[source],translations:target}}});
  }};
  const request=body=>action({request:new Request('https://test.invalid/api',{method:'POST',headers:{authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify(body)}),params:{jobId:'job',itemId:'item'}});
  return {calls,source,request,setTarget:rows=>target=rows,mismatch:()=>mismatch=true,close:()=>{globalThis.fetch=originalFetch;delete globalThis.__publicationQaAdmin;}};
}
const preflight={intent:'preflight',expectedValue:'Approved value',expectedSourceValue:'Original'};
test('12Z: standard preflight is read-only and refuses source or approval drift',async()=>{
  const f=fixture();try{
    let response=await f.request(preflight);
    assert.equal(response.status,200);assert.equal((await response.json()).ready,true);
    assert.deepEqual(f.calls,['lookup','prepare','source']);
    response=await f.request({...preflight,expectedValue:'Old value'});
    assert.equal(response.status,409);
    f.source.digest='changed';response=await f.request(preflight);assert.equal(response.status,409);
    assert.ok(!f.calls.includes('mutation')&&!f.calls.includes('confirm'));
  }finally{f.close();}
});
test('12Z: no unconfirmed write, detects new external translation after preflight',async()=>{
  const f=fixture();try{
    const {snapshot}=await (await f.request(preflight)).json();
    assert.equal((await f.request({intent:'publish',snapshot})).status,400);
    f.setTarget([{...live,value:'External'}]);
    assert.equal((await f.request({intent:'publish',snapshot,confirm:true})).status,409);
    assert.ok(!f.calls.includes('mutation')&&!f.calls.includes('confirm'));
  }finally{f.close();}
});
test('12Z: read-back occurs before local confirmation and mismatches are not confirmed',async()=>{
  const f=fixture();try{
    const {snapshot}=await (await f.request(preflight)).json();
    const response=await f.request({intent:'publish',snapshot,confirm:true});
    assert.equal(response.status,200);
    assert.equal((await response.json()).verification.status,'VERIFIED');
    assert.ok(f.calls.indexOf('mutation')<f.calls.indexOf('readback'));
    assert.ok(f.calls.indexOf('readback')<f.calls.indexOf('confirm'));
  }finally{f.close();}
  const bad=fixture();try{
    const {snapshot}=await (await bad.request(preflight)).json();bad.mismatch();
    const response=await bad.request({intent:'publish',snapshot,confirm:true});
    assert.equal(response.status,409);assert.ok(bad.calls.includes('mutation'));assert.ok(!bad.calls.includes('confirm'));
  }finally{bad.close();}
});
test('12Z: reconciliation only reads; cannot write a missing approved translation',async()=>{
  const f=fixture();try{
    const req={intent:'reconcile',confirm:true,expectedValue:'Approved value',expectedSourceValue:'Original'};
    assert.equal((await f.request(req)).status,409);
    f.setTarget([live]);assert.equal((await f.request(req)).status,200);
    assert.ok(!f.calls.includes('mutation'));assert.ok(f.calls.includes('confirm'));
  }finally{f.close();}
});
test('12Z: theme dry-run uses the same signed validation, no lock before passing preflight',()=>{
  const theme=readFileSync('app/routes/api.shopify.theme-drafts.ts','utf8');
  const service=readFileSync('backend/src/translation-jobs/theme-draft-translation.service.ts','utf8');
  const ui=readFileSync('app/routes/app._index.tsx','utf8');
  assert.ok(theme.indexOf('if (preflightOnly) {')<theme.indexOf('mutation AcaThemePublish'));
  assert.ok(service.indexOf('if (preflightOnly) return { ready: true')<service.indexOf('item.publicationClaim = { token'));
  assert.match(theme,/requested\.snapshot/);
  assert.match(theme,/verify-published/);
  assert.match(ui,/aca-pz-list/);assert.match(ui,/aca-pz-detail/);
  assert.match(ui,/validPublicationBatch\(rows\)/);assert.match(ui,/setReviewConfirmation\(\{/);
});
