import test from 'node:test';
import assert from 'node:assert/strict';
import { attestDiscardedReopen } from './discarded-reopen.server.ts';
test('13C.5 proof binds fresh digest to exact saved source and target; changed text never attests',async()=>{
  const prior=process.env.SHOPIFY_API_SECRET;process.env.SHOPIFY_API_SECRET='qa-only';
  const input={kind:'THEME',workId:'draft',field:'heading',gid:'gid://shopify/OnlineStoreThemeJsonTemplate/index?theme_id=123',key:'heading',digest:'old',sourceValue:'Ceramica di Vietri',sourceLocale:'it',targetLocale:'en',revision:'rev',themeId:'123'};
  const response=(value,digest='new')=>async()=>({json:async()=>({data:{theme:{id:'gid://shopify/OnlineStoreTheme/123'},translatableResource:{resourceId:input.gid,
    translatableContent:[{key:'heading',value,locale:'it',type:'SINGLE_LINE_TEXT_FIELD',digest}],translations:[]}}})});
  try{
    assert.equal(await attestDiscardedReopen(response(input.sourceValue),'qa.myshopify.com',input),null);
    const fresh=await attestDiscardedReopen(response(input.sourceValue),'qa.myshopify.com',{...input,allowDigestRefresh:true});
    assert.equal(fresh.proof.digest,'new');assert.equal(fresh.proof.originalDigest,'old');assert.equal(fresh.proof.targetDigest,null);
    assert.equal(await attestDiscardedReopen(response('Nuovo testo'),'qa.myshopify.com',{...input,allowDigestRefresh:true}),null);
  }finally{if(prior===undefined)delete process.env.SHOPIFY_API_SECRET;else process.env.SHOPIFY_API_SECRET=prior;}
});
