import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';

const read=p=>readFileSync(p,'utf8');
const source=read('app/routes/app._index.tsx');
const css=read('app/lib/store-content-studio.css');
const themeCss=read('app/lib/theme-studio.css');
const links=read('app/lib/scan-availability.tsx');
const studio=read('app/lib/theme-studio.tsx');
function moduleUrl(path,imports={}){
  let js=ts.transpileModule(read(path),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  js=js.replace(/^import "\.\/(?:theme-studio|scan-loading)\.css";\s*$/gm,'');
  for(const name of ['react','react/jsx-runtime'])js=js.replaceAll('from "'+name+'"','from '+JSON.stringify(import.meta.resolve(name)));
  for(const [name,url] of Object.entries(imports))js=js.replaceAll('from "'+name+'"','from '+JSON.stringify(url));
  return 'data:text/javascript;base64,'+Buffer.from(js).toString('base64');
}
const domain=moduleUrl('app/lib/theme-studio-domain.ts',{'./theme-resource-identity':moduleUrl('app/lib/theme-resource-identity.ts')});
const fieldInspector=moduleUrl('app/lib/field-inspector.tsx',{'./review-studio':moduleUrl('app/lib/review-studio.ts'),'./resource-destinations':moduleUrl('app/lib/resource-destinations.ts'),'./scan-loading':moduleUrl('app/lib/scan-loading.tsx')});
const {ThemeTranslationStudio}=await import(moduleUrl('app/lib/theme-studio.tsx',{'./theme-studio-domain':domain,'./scan-loading':moduleUrl('app/lib/scan-loading.tsx'),'./theme-workspace-domain':moduleUrl('app/lib/theme-workspace-domain.ts',{'./review-studio':moduleUrl('app/lib/review-studio.ts')}),'./theme-coverage-evidence':moduleUrl('app/lib/theme-coverage-evidence.ts'),'./field-inspector':fieldInspector,'./content-preview':'data:text/javascript,export function ContentIdentity({children}){return children}'}));
const locales=[{locale:'it',primary:true,name:'Italiano'},{locale:'en',name:'English',published:true}];
const live={id:'gid://shopify/OnlineStoreTheme/123',name:'ACA main',role:'MAIN'};
const off={id:'gid://shopify/OnlineStoreTheme/456',name:'ACA draft',role:'UNPUBLISHED'};
const render=(props={})=>renderToStaticMarkup(createElement(ThemeTranslationStudio,{language:'it',themes:[live,off],locales,read:()=>{throw new Error('No requests on initial render')},inventoryBusy:false,inventoryError:null,onReload:()=>{},onOpenDraft:()=>{},...props}));

test('12V.2 full-width preview spans the metadata and actions grid rather than stretching only the right column',()=>{
  assert.match(css,/\.aca-store-content-studio \.aca-sc-row-meta>\.aca-sc-resource-links\{display:contents\}/);
  assert.match(css,/\.aca-sc-preview-panel\{grid-column:1\/-1;width:100%/);
  assert.match(css,/\.aca-sc-preview-groups\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/\.aca-sc-scope,\.aca-sc-preview-groups\{grid-template-columns:minmax\(0,1fr\)/);
  assert.doesNotMatch(css,/width:min\(100%,360px\)/);
  assert.match(links,/previewButton\.current\?\.focus\(\)/);
  assert.match(links,/groupStorePreviews\(current\?\.links\?\?\[\],id\)/);
  assert.match(links,/href=\{link.url\}/);
});
test('12V.2 product-only scope remains explicit and default-safe; results remain matching-scan gated',()=>{
  assert.match(source,/scannerResourceType==="PRODUCT"&&<div className="aca-sc-scope"/);
  assert.match(source,/scannerResourceType==="PRODUCT"&&targetedProductScan&&<div className="aca-sc-product-id"/);
  assert.match(source,/setTargetedProductScan\(event.target.value==="PRODUCT"\)/);
  assert.match(source,/targetedProductScan&&\(!singleGid\|\|scannerResourceType!=="PRODUCT"\)/);
  assert.match(source,/showingScan&&scannerResult\?\.summary&&<>/);
});
test('12W.1 scanner retains mounted translations; diagnostic panes moved to Settings',()=>{
  assert.match(source,/\[themeDiagnosticView,setThemeDiagnosticView\]=useState<"files"\|"advanced">\("files"\)/);
  assert.match(source,/id="aca-theme-tool-translations"[\s\S]{0,100}hidden=\{activeTab!=="scanner"\|\|scannerMode!=="THEME"\}/);
  for(const view of ['files','advanced']){
    assert.match(source,new RegExp('id="aca-theme-tool-'+view+'"[\\s\\S]{0,100}hidden=\\{themeDiagnosticView!=="'+view+'"\\}'));
  }
  assert.match(source,/activeTab==="settings"&&settingsView==="theme-diagnostics"/);
  assert.match(themeCss,/\.aca-ts-tool-pane\[hidden\]\{display:none!important\}/);
  assert.match(source,/onClick=\{scanSelectedTheme\}/);
  assert.match(source,/onClick=\{auditThemeCoverage\}/);
  assert.match(source,/onOpenDraft=\{\(id,key\)=>openThemeWork\(id,key\)\}/);
});
test('12V.2 initial render waits for saved scan; six category cards remain available without invented counts',()=>{
  const html=render();
  assert.match(html,/Caricamento ultima scansione/);
  assert.match(studio,/THEME_CATEGORIES.map\(c=><div key=\{c.type\} className="aca-ts-category-info"/);
  assert.match(studio,/Non ancora analizzato/);
  assert.match(studio,/Scansiona tema/);
  assert.doesNotMatch(html,/Scansiona tema/);
  assert.doesNotMatch(html,/class="aca-ts-kpis"|<progress|0 disponibili|0 risorse/);
});
test('12V.2 missing inventory or error does not render a misleading scan or pre-scan catalog',()=>{
  for(const html of [render({themes:[]}),render({locales:[locales[0]]}),render({inventoryError:'Inventory unavailable'})]){
    assert.doesNotMatch(html,/class="aca-ts-before-scan"|class="aca-ts-kpis"|Scansiona tema/);
    assert.match(html,/Caricamento ultima scansione/);
  }
  assert.match(studio,/Seleziona un tema e una lingua disponibile/);
  assert.match(render({inventoryError:'Inventory unavailable'}),/Inventory unavailable/);
});
test('12V.2 after a scan content and detail flow vertically; partial coverage guards remain unchanged',()=>{
  assert.match(themeCss,/\.aca-ts-workspace\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(themeCss,/\.aca-ts-content-panel>\.aca-ts-list\{max-height:none;overflow:visible\}/);
  assert.match(studio,/\{report&&!busy&&<div className="aca-ts-workspace">/);
  assert.match(studio,/\{expanded&&<div className="aca-ts-detail"><Detail/);
  assert.match(studio,/const verified=!!report&&complete&&rows.length>0/);
  assert.match(studio,/Copertura del tema da verificare/);
});
