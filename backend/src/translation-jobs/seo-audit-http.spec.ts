import {EventEmitter} from 'node:events';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {lookup} from 'node:dns/promises';
import {request} from 'node:https';
import {readPublicPage,HTTP_LIMIT} from './seo-audit-http.js';
vi.mock('node:dns/promises',()=>({lookup:vi.fn()}));
vi.mock('node:https',()=>({request:vi.fn()}));
const url='https://shop.example.com/en/products/ceramics';
const mockLookup=vi.mocked(lookup) as unknown as ReturnType<typeof vi.fn>;
const mockRequest=vi.mocked(request) as unknown as ReturnType<typeof vi.fn>;
function reply(statusCode:number,headers:Record<string,string>,chunks:Buffer[]=[]){
 const res=Object.assign(new EventEmitter(),{statusCode,headers,destroy:vi.fn()});
 mockRequest.mockImplementation((_url,options,callback)=>{
  const req=Object.assign(new EventEmitter(),{end:()=>{
   callback(res);for(const chunk of chunks)res.emit('data',chunk);res.emit('end');
  }});
  const done=vi.fn();options.lookup('fake',{},done);expect(done).toHaveBeenCalledWith(null,'8.8.8.8',4);
  return req;
 });
 return res;
}
describe('13D.3 public HTTPS fetch with pinned DNS and bounded body',()=>{
 beforeEach(()=>{vi.clearAllMocks();mockLookup.mockResolvedValue([{address:'8.8.8.8',family:4}]);});
 it('never sends a connection when resolution includes a non-public IP',async()=>{
  mockLookup.mockResolvedValue([{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]);
  await expect(readPublicPage(url)).rejects.toThrow('UNSAFE_DNS');expect(mockRequest).not.toHaveBeenCalled();
 });
 it('pins DNS and never follows redirects or forwards credentials',async()=>{
  reply(302,{location:'https://127.0.0.1/admin?token=redacted'});
  const page=await readPublicPage(url);
  expect(mockRequest).toHaveBeenCalledOnce();
  expect(page).toMatchObject({status:302,reason:'REDIRECT',html:null,redirect:'https://127.0.0.1/admin'});
  const options=mockRequest.mock.calls[0][1];
  expect(options).toMatchObject({method:'GET',agent:false,family:4});
  expect(Object.keys(options.headers).sort()).toEqual(['Accept','Accept-Encoding','User-Agent']);
 });
 it('makes a single bounded request; rejects oversize and unsupported documents',async()=>{
  const res=reply(200,{'content-type':'text/html; charset=utf-8'},[Buffer.alloc(HTTP_LIMIT+1)]);
  expect((await readPublicPage(url)).reason).toBe('BODY_LIMIT');expect(res.destroy).toHaveBeenCalled();
  reply(200,{'content-type':'application/json'},[Buffer.from('{}')]);
  expect((await readPublicPage(url)).reason).toBe('UNSUPPORTED_DOCUMENT');
  reply(200,{'content-type':'text/html; charset=utf-8'},[Buffer.from('<html></html>')]);
  expect((await readPublicPage(url)).html).toBe('<html></html>');
 });
});
