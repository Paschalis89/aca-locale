import {afterEach,describe,expect,it,vi} from 'vitest';
import {SeoAuditSourceService} from './seo-audit-source.service.js';
import {readPublicPage} from './seo-audit-http.js';
vi.mock('./seo-audit-http.js',async importOriginal=>({...await importOriginal<typeof import('./seo-audit-http.js')>(),readPublicPage:vi.fn()}));
const resource={gid:'gid://shopify/Product/123',title:'Product',resourceType:'PRODUCT'};
const config={get:(key:string)=>key==='ACA_LOCALE_WEB_INTERNAL_URL'?'http://web:3000':'qa-secret'};
describe('13D.3 trusted public URL resolution',()=>{
 afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});
 it('uses only the trusted internal resolver, exact resource+locale and a capped set of resolved URLs',async()=>{
  const links=['one','two','three','four'].map(s=>'https://shop.example.com/'+s+'/products/a');
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({links,reason:null})));
  vi.stubGlobal('fetch',fetcher);
  vi.mocked(readPublicPage).mockResolvedValue({status:404,contentType:'text/html',robots:'',redirect:null,html:null,reason:'HTTP_STATUS'});
  const report=await new SeoAuditSourceService(config as never).inspect('qa.myshopify.com','en',resource);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0][0]).toBe('http://web:3000/internal/shopify/seo-audit-links');
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({shopifyDomain:'qa.myshopify.com',locale:'en',gid:resource.gid});
  expect(fetcher.mock.calls[0][1].redirect).toBe('error');
  expect(vi.mocked(readPublicPage).mock.calls.flat()).toEqual(links.slice(0,3));
  expect(report.omitted).toBe(1);expect(report.pages).toHaveLength(3);
 });
 it('never sends public requests for an unresolved locale or unsafe URL',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({links:[],reason:'LOCALE_UNPUBLISHED'}))).mockResolvedValueOnce(new Response(JSON.stringify({links:['https://127.0.0.1/pages/a']})));
  vi.stubGlobal('fetch',fetcher);
  const api=new SeoAuditSourceService(config as never);
  expect((await api.inspect('qa.myshopify.com','en',resource)).reason).toBe('LOCALE_UNPUBLISHED');
  const r=await api.inspect('qa.myshopify.com','en',resource);
  expect(r.pages[0].checks[0]).toMatchObject({severity:'NOT_CHECKED',detail:'UNSAFE_URL'});
  expect(readPublicPage).not.toHaveBeenCalled();
 });
});
