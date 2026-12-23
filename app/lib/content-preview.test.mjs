import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
const read=p=>readFileSync(p,'utf8');
function moduleUrl(path,imports={}){
  let js=ts.transpileModule(read(path),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  js=js.replace(/^import "\.\/content-preview\.css";\s*$/gm,'');
  for(const name of ['react','react/jsx-runtime'])js=js.replaceAll('from "'+name+'"','from '+JSON.stringify(import.meta.resolve(name)));
  for(const [name,url] of Object.entries(imports))js=js.replaceAll('from "'+name+'"','from '+JSON.stringify(url));
  return 'data:text/javascript;base64,'+Buffer.from(js).toString('base64');
}
const identity=moduleUrl('app/lib/theme-resource-identity.ts');
const destinations=moduleUrl('app/lib/resource-destinations.ts');
const deps={'./theme-resource-identity':identity,'./resource-destinations':destinations};
const domain=moduleUrl('app/lib/content-preview-domain.ts',deps);
const cache=moduleUrl('app/lib/content-preview-cache.ts',{'./content-preview-domain':domain,...deps});
const d=await import(domain);
const {createContentPreviewCache}=await import(cache);
const ui=await import(moduleUrl('app/lib/content-preview.tsx',{'./content-preview-domain':domain,'./content-preview-cache':cache,'./theme-studio-domain':moduleUrl('app/lib/theme-studio-domain.ts',deps),...deps}));
const gid='gid://shopify/OnlineStoreThemeJsonTemplate/page.contact?theme_id=123';
const filename='templates/page.contact.json';
const photo='https://cdn.shopify.com/s/files/1/a.jpg?v=5';
const product='gid://shopify/Product/123';
const manifest=(locations)=>({gid,filename,role:'MAIN',locations:locations.map(({imageRef,...row})=>({...row,image:imageRef?{url:photo,alt:''}:null}))});
const fixture=()=>JSON.stringify({sections:{slideshow_abc:{type:'slideshow',settings:{image:'shopify://shop_images/a.jpg'},blocks:{hero_def:{type:'hero',settings:{title:'Dal vivo',secret:'Do not return this raw content'}},hero_other:{type:'hero',disabled:true,settings:{title:'Other',image:'shopify://shop_images/other.jpg'}}}}}});
const rendered=(value)=>value.parts.map(p=>p.text).join('');
test('13C.3 search excerpts center the match deep in long content, stripping HTML and highlighting literal text',()=>{
 const s=d.searchSnippet('<p>'+('Un quadro originale. '.repeat(60))+'dal <strong>vivo</strong> &amp; a colori.</p>','DAL vivo');
 assert.equal(s.matched,true);assert.match(rendered(s),/^… .*dal vivo & a colori/);
 assert.equal(s.parts.filter(p=>p.match).map(p=>p.text).join(''),'dal vivo');
 assert.ok(rendered(s).length<=184);
 assert.equal(d.plainPreview('<script>secret()</script><p>A&nbsp;B</p><div>&#x1F3A8;</div>'),'A B 🎨');
 assert.equal(d.searchSnippet('a.* b','a.*').parts[0].match,true);
 assert.equal(d.searchSnippet('abc','a.*').matched,false);
});
test('13C.3 search snippet is plain React text, target matches are rendered and escaped',()=>{
 const html=renderToStaticMarkup(createElement(ui.ContentSnippet,{source:'Originale',target:'<b>Live</b> &lt;img onerror=alert(1)&gt;',search:'live',it:true}));
 assert.match(html,/<mark>Live<\/mark>/);assert.match(html,/Traduzione/);assert.doesNotMatch(html,/<img\b/);assert.doesNotMatch(html,/Originale/);
 const prior=renderToStaticMarkup(createElement(ui.ContentSnippet,{source:'Originale',target:'In person',proposal:'Live',search:'live',it:true}));
 assert.match(prior,/Proposta precedente/);assert.match(prior,/<mark>Live<\/mark>/);assert.doesNotMatch(prior,/Traduzione approvata/);
 const plain=renderToStaticMarkup(createElement(ui.ContentSnippet,{source:'dal vivo',target:'live',search:'',it:true}));assert.match(plain,/dal vivo/);
});
test('13C.3 CDN URLs accepted only for HTTPS raster images, stripped from tracking or credentials',()=>{
 assert.match(d.imageUrl(photo+'&token=x'),/width=240/);assert.doesNotMatch(d.imageUrl(photo+'&token=x'),/token/);
 for(const url of ['http://cdn.shopify.com/a.jpg','https://cdn.shopify.com.evil.test/a.jpg','https://user:pass@cdn.shopify.com/a.jpg','https://cdn.shopify.com/a.svg','https://cdn.shopify.com/a.jpg#x','data:image/png;base64,abc'])assert.equal(d.imageUrl(url),null);
});
test('13C.3 image identity checks reject mismatched GIDs and media types',()=>{
 const n={id:product,__typename:'Product',featuredMedia:{__typename:'MediaImage',preview:{image:{url:photo,altText:'Opera'}}}};
 assert.equal(d.storeImage(n,product).alt,'Opera');
 assert.equal(d.storeImage({...n,id:'gid://shopify/Product/999'},product),null);
 assert.equal(d.storeImage({...n,featuredMedia:{...n.featuredMedia,__typename:'Video'}},product),null);
 assert.equal(d.storeImage({id:'gid://shopify/Article/8',__typename:'Article',image:{url:photo}},'gid://shopify/Article/8').alt,'');
});
test('13C.3 exact template or group resource only, never infer a theme from other resources',()=>{
 assert.equal(d.themeFilename(gid),filename);
 assert.equal(d.themeFilename('gid://shopify/OnlineStoreThemeSectionGroup/header-group?theme_id=123'),'sections/header-group.json');
 for(const bad of ['gid://shopify/OnlineStoreThemeJsonTemplate/page.contact','gid://shopify/OnlineStoreThemeJsonTemplate/a..b?theme_id=123','gid://shopify/OnlineStoreThemeLocaleContent/123','gid://shopify/OnlineStoreThemeJsonTemplate/page.contact?theme_id=123&theme_id=999'])assert.equal(d.themeFilename(bad),null);
});
test('13C.3 JSON section, block and setting exact match; generated comments, inherited image and disabled flag',()=>{
 const rows=d.extractThemeLocations('/* generated by Shopify */\n'+fixture());
 assert.equal(rows.length,3);
 assert.doesNotMatch(JSON.stringify(rows),/Do not return this raw content|Dal vivo/);
 const loc=d.locateThemeField(manifest(rows),'section.page.contact.json.slideshow_abc.hero_def.title:abc');
 assert.deepEqual(loc.path,['slideshow_abc','hero_def']);
 assert.deepEqual(loc.types,['slideshow','hero']);assert.ok(loc.image);
 assert.equal(d.locateThemeField(manifest(rows),'section.page.contact.slideshow_abc.hero_other.title:x').disabled,true);
 assert.equal(d.locateThemeField(manifest(rows),'section.index.slideshow_abc.hero_def.title:x'),null);
 assert.equal(d.locateThemeField(manifest(rows),'section.page.contact.slideshow_abc.hero_def.body:x'),null);
 assert.equal(d.locateThemeField({...manifest(rows),filename:'templates/index.json'},'section.page.contact.slideshow_abc.hero_def.title:x'),null);
});
test('13C.3 no arbitrary images or paths when configuration is ambiguous, invalid, or oversized',()=>{
 const r=d.extractThemeLocations(JSON.stringify({sections:{main:{type:'main',settings:{image:'shopify://shop_images/a.jpg',mobile_image:'shopify://shop_images/b.jpg',title:'Title'}}}}));
 assert.equal(r[0].imageRef,null);
 assert.equal(d.extractThemeLocations('not JSON'),null);
 assert.equal(d.extractThemeLocations('x'.repeat(600001)),null);
 assert.equal(d.shopImageFilename('shopify://shop_images/a%20b.jpg'),'a b.jpg');
 assert.equal(d.shopImageFilename('shopify://shop_images/../a.jpg'),null);
 assert.equal(d.shopImageFilename('shopify://shop_images/a%22.jpg'),null);
});
test('13C.3 file lookup fails closed for pagination or ambiguous filenames',()=>{
 const node={id:'gid://shopify/MediaImage/1',__typename:'MediaImage',image:{url:photo}};
 assert.ok(d.exactFileImages(['a.jpg'],[node],false).get('a.jpg'));
 assert.equal(d.exactFileImages(['a.jpg'],[node],true).size,0);
 assert.equal(d.exactFileImages(['a.jpg'],[node,{...node,id:'gid://shopify/MediaImage/2'}],false).size,0);
 assert.equal(d.exactFileImages(['b.jpg'],[node],false).size,0);
});
test('13C.3 store cache batches visible IDs, deduplicates and isolates provider lifetimes',async()=>{
 const calls=[];const read=async(url)=>{calls.push(url);const gids=new URLSearchParams(url.split('?')[1]).getAll('gid');return {kind:'store',rows:gids.map(gid=>({gid,image:{url:photo,alt:'A'}}))};};
 const c=createContentPreviewCache(read);const p=c.store(product);
 assert.equal(c.store(product),p);
 const results=await Promise.all([p,...Array.from({length:25},(_,i)=>c.store('gid://shopify/Product/'+(i+300)))]);
 assert.equal(calls.length,2);assert.ok(results.every(x=>x?.alt==='A'));
 const other=createContentPreviewCache(read);await other.store(product);assert.equal(calls.length,3);
 assert.equal(await c.store('gid://shopify/Page/123'),null);assert.equal(calls.length,3);
 c.dispose();other.dispose();
});
test('13C.3 theme cache deduplication, bounded concurrency, correct resource and fallback',async()=>{
 let active=0,peak=0,calls=0;
 const c=createContentPreviewCache(async(url)=>{
  ++calls;++active;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,10));--active;
  const g=new URLSearchParams(url.split('?')[1]).get('gid');return {kind:'theme',manifest:{gid:g,filename:d.themeFilename(g),role:'MAIN',locations:[]}};
 });
 const p=c.theme(gid);assert.equal(c.theme(gid),p);
 assert.equal(await c.theme('gid://shopify/OnlineStoreThemeLocaleContent/123'),null);
 const results=await Promise.all([p,...Array.from({length:5},(_,i)=>c.theme('gid://shopify/OnlineStoreThemeJsonTemplate/page.p'+i+'?theme_id=123'))]);
 assert.ok(results.every(Boolean));assert.equal(calls,6);assert.equal(peak,2);c.dispose();
 const fail=createContentPreviewCache(async()=>({kind:'theme',manifest:{gid:'wrong',filename,locations:[]}}));
 assert.equal(await fail.theme(gid),null);fail.dispose();
});
test('13C.3 cache disposed before fetch, no background calls',async()=>{
 let calls=0;const c=createContentPreviewCache(async()=>{calls++;throw Error('unexpected');});const p=c.store(product);c.dispose();assert.equal(await p,null);assert.equal(calls,0);
});
test('13C.3 read-only authenticated route, bounded requests and shared components connected to all sections',()=>{
 const route=read('app/routes/api.shopify.content-context.ts');
 assert.match(route,/authenticate\.admin\(request\)/);assert.match(route,/request.method!=="GET"/);
 assert.doesNotMatch(route,/mutation\s+|translationsRegister|themeFilesUpsert/);
 assert.match(route,/MAX_STORE_IDS=20/);assert.match(route,/private, no-store/);
 const main=read('app/routes/app._index.tsx');
 assert.match(main,/<ContentPreviewProvider key=\{shop\}/);assert.match(main,/<ContentSnippet source=\{row.source\} target=\{row.value\} proposal=\{row.proposal\} search=\{reviewSearch\}/);
 assert.match(main,/<ContentContextCard gid=\{selectedThemeReview.draft.resourceGid\}/);
 assert.match(main,/<ContentContextCard gid=\{reviewItem.field/);
 assert.match(main,/<ContentIdentity gid=\{group.resourceId\}/);
 assert.match(read('app/lib/store-content-studio.tsx'),/<ContentIdentity gid=\{resource.gid\}/);
 assert.match(read('app/lib/theme-studio.tsx'),/<ContentIdentity gid=\{row.resourceId\} field=\{f.key\}/);
});
test('13C.3 authenticated route returns only matching Shopify images and rejects invalid requests without GraphQL',async()=>{
 const auth='data:text/javascript,export const authenticate={admin:(request)=>globalThis.__aca13c3Auth(request)}';
 const {loader}=await import(moduleUrl('app/routes/api.shopify.content-context.ts',{'../shopify.server':auth,'../lib/resource-destinations':destinations,'../lib/theme-resource-identity':identity,'../lib/content-preview-domain':domain}));
 let authCalls=0,queries=0;
 globalThis.__aca13c3Auth=async()=>{authCalls++;return {session:{scope:'read_products'},admin:{graphql:async(query,{variables})=>{
   queries++;assert.match(query,/AcaContentContextNodes/);assert.deepEqual(variables.ids,[product]);
   return {json:async()=>({data:{nodes:[{id:product,__typename:'Product',featuredMedia:{__typename:'MediaImage',preview:{image:{url:photo}}}},{id:'gid://shopify/Product/999',__typename:'Product'}]}})};
 }}};};
 const call=async(params,method='GET')=>loader({request:new Request('https://app.test/api/shopify/content-context?'+params,{method})});
 try{
   assert.equal((await call('kind=store&gid='+encodeURIComponent(product),'POST')).status,405);
   assert.equal((await call('kind=store&gid='+encodeURIComponent(product)+'&gid='+encodeURIComponent(product))).status,400);
   assert.equal((await call('kind=store&gid='+encodeURIComponent('gid://shopify/Page/123'))).status,400);
   assert.equal((await call('kind=theme&gid='+encodeURIComponent(gid))).status,403);
   assert.equal(queries,0);
   const response=await call('kind=store&gid='+encodeURIComponent(product));
   assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
   assert.deepEqual((await response.json()).rows.map(r=>r.gid),[product]);
   assert.equal(queries,1);assert.equal(authCalls,5);
 }finally{delete globalThis.__aca13c3Auth;}
});
test('13C.3 theme endpoint reads exact theme and exact file and never returns raw configuration',async()=>{
 const auth='data:text/javascript,export const authenticate={admin:(request)=>globalThis.__aca13c3Auth(request)}';
 const {loader}=await import(moduleUrl('app/routes/api.shopify.content-context.ts',{'../shopify.server':auth,'../lib/resource-destinations':destinations,'../lib/theme-resource-identity':identity,'../lib/content-preview-domain':domain}));
 let calls=0,wrong=false;
 globalThis.__aca13c3Auth=async()=>({session:{scope:'read_themes'},admin:{graphql:async(query,{variables})=>{
   calls++;
   if(query.includes('AcaContentContextTheme')){
      assert.deepEqual(variables,{id:'gid://shopify/OnlineStoreTheme/123',filenames:[filename]});
      return {json:async()=>({data:{theme:{id:'gid://shopify/OnlineStoreTheme/'+(wrong?'999':'123'),role:'MAIN',files:{nodes:[{filename,size:fixture().length,body:{content:fixture()}}],pageInfo:{hasNextPage:false},userErrors:[]}}}})};
   }
   assert.match(query,/AcaContentContextImages/);assert.match(variables.search,/filename:"a.jpg"/);
   return {json:async()=>({data:{files:{nodes:[{id:'gid://shopify/MediaImage/1',__typename:'MediaImage',image:{url:photo}}],pageInfo:{hasNextPage:false}}}})};
 }}});
 const call=()=>loader({request:new Request('https://app.test/api/shopify/content-context?kind=theme&gid='+encodeURIComponent(gid))});
 try {
   const result=await call();assert.equal(result.status,200);const body=await result.json();assert.equal(body.manifest.gid,gid);assert.equal(calls,2);
   assert.doesNotMatch(JSON.stringify(body),/Do not return this raw content|Dal vivo/);
   assert.ok(d.locateThemeField(body.manifest,'section.page.contact.json.slideshow_abc.hero_def.title:x').image);
   wrong=true;assert.equal((await call()).status,502);assert.equal(calls,3);
 }finally{delete globalThis.__aca13c3Auth;}
});
