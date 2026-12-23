import {describe,expect,it} from 'vitest';
import {analyzePage,unavailablePage} from './seo-audit-domain.js';
import {isPublicIpv4,safeAuditUrl,type AuditResponse} from './seo-audit-http.js';
const url='https://shop.example.com/en/products/ceramics';
const html=`<!doctype html><html lang="en"><head>
<title>Original handmade ceramics from Amalfi</title>
<meta name="description" content="Discover authentic ceramics made by selected local artisans on the Amalfi Coast, Italy.">
<link rel="canonical" href="${url}"><link rel="alternate" hreflang="en" href="${url}">
<link rel="alternate" hreflang="it" href="https://shop.example.com/products/ceramica">
<meta property="og:title" content="Ceramics"><meta property="og:description" content="Handmade">
<meta content="https://shop.example.com/image.jpg" property="og:image">
<script type="application/ld+json">{"@type":"Product","name":"Ceramics"}</script>
<!-- <meta name="robots" content="noindex"><h1>Fake</h1> -->
<script>const x='<h1>Fake</h1><meta name="robots" content="noindex">';</script>
</head><body><h1>Ceramics</h1><template><h1>Fake</h1></template></body></html>`;
const response=(source:string|null,patch:Partial<AuditResponse>={}):AuditResponse=>({status:200,html:source,contentType:'text/html; charset=utf-8',robots:'',redirect:null,reason:null,...patch});
describe('13D.3 public HTML audit',()=>{
 it('passes all checks for an explicit complete example without counting comments, script or template',()=>{
  const p=analyzePage(url,'en',response(html));
  expect(p.checks).toHaveLength(10);
  expect(p.checks.every(c=>c.severity==='PASS')).toBe(true);
  expect(p.title).toContain('Amalfi');
 });
 it('reports live metadata, noindex, regional mismatch, missing self alternate, invalid JSON-LD and H1',()=>{
  const bad=html.replace('lang="en"','lang="it"').replace('<title>Original handmade ceramics from Amalfi</title>','<title>x</title>')
   .replace('rel="canonical" href="'+url,'rel="canonical" href="https://shop.example.com/other')
   .replace('hreflang="en"','hreflang="fr"').replace('{"@type":"Product","name":"Ceramics"}','not JSON')
   .replace('<h1>Ceramics</h1>','<h1>One</h1><h1>Two</h1>');
  const p=analyzePage(url,'en',response(bad,{robots:'googlebot: noindex'}));
  const outcomes=Object.fromEntries(p.checks.map(c=>[c.code,c.severity]));
  expect(outcomes).toMatchObject({HTTP:'PASS',INDEXABILITY:'ERROR',LANGUAGE:'ERROR',CANONICAL:'WARNING',HREFLANG:'WARNING',TITLE:'WARNING',H1:'WARNING',JSON_LD:'WARNING'});
 });
 it('handles malformed and password responses without presenting a fake passing audit',()=>{
  for(const sample of [html.replace('</html>',''),html.replace('<body>','<body><form action="/password"></form>')]){
   const p=analyzePage(url,'en',response(sample));
   expect(p.checks.every(c=>c.severity==='NOT_CHECKED')).toBe(true);
  }
  expect(unavailablePage(url,'REDIRECT',302).checks[0].severity).toBe('WARNING');
  expect(unavailablePage(url,'HTTP_STATUS',404).checks[0].severity).toBe('ERROR');
  expect(analyzePage(url,'en',response(null,{reason:'BODY_LIMIT'})).checks.every(c=>c.severity==='NOT_CHECKED')).toBe(true);
 });
 it('treats duplicate hreflang and invalid canonical as warnings; detects robots meta',()=>{
  const p=analyzePage(url,'en',response(html.replace('</head>','<meta name="robots" content="noindex"><link rel="alternate" hreflang="en" href="/other"><link rel="canonical" href="/other"></head>')));
  expect(p.checks.find(c=>c.code==='INDEXABILITY')?.severity).toBe('ERROR');
  expect(p.checks.find(c=>c.code==='CANONICAL')?.severity).toBe('WARNING');
  expect(p.checks.find(c=>c.code==='HREFLANG')?.severity).toBe('WARNING');
 });
});
describe('13D.3 public network boundary',()=>{
 it('accepts verified storefront-shaped HTTPS only, including encoded Unicode slug',()=>{
  for(const s of [url,'https://shop.example.com/en-us/blogs/journal/a','https://shop.example.com/pages/caff%C3%A8'])expect(safeAuditUrl(s)).not.toBeNull();
  for(const s of ['http://shop.example.com/pages/a','https://localhost/pages/a','https://foo.internal/pages/a','https://127.0.0.1/pages/a','https://[::1]/pages/a','https://user@shop.example.com/pages/a','https://shop.example.com:8443/pages/a','https://shop.example.com/pages/a?token=x','https://shop.example.com/admin','https://shop.example.com/pages/a%2Fb','https://shop.example.com/pages/a#x','https://shop.example.com/pages/%252e'])expect(safeAuditUrl(s),s).toBeNull();
 });
 it('rejects private, carrier, metadata, multicast, documentation, loopback and IPv6 destinations',()=>{
  for(const ip of ['0.0.0.1','10.0.0.1','100.100.100.200','127.1.2.3','169.254.169.254','172.31.0.1','192.168.1.1','192.0.2.1','198.18.2.3','198.51.100.1','203.0.113.1','224.1.1.1','240.0.0.1','168.63.129.16','::ffff:127.0.0.1','::1'])expect(isPublicIpv4(ip),ip).toBe(false);
  expect(isPublicIpv4('8.8.8.8')).toBe(true);
 });
});
