import {describe,it,expect} from 'vitest';
import {randomBytes} from 'node:crypto';
import {allowedProperty,validPage,seal,unseal,tokenKey,defaultFilters,parseFilters,parseRows,queryBody,total,missingDateRanges,dateSeries,daysBetween,opportunities,country3,inspectionResult,type GscReportData} from './gsc-domain.js';
const host='amalficoastartistry.com',property='sc-domain:'+host;
describe('GSC deterministic constraints',()=>{
 it('encrypts credentials with shop-bound authenticated encryption',()=>{
  const key=randomBytes(32),c=seal(key,'shop-a','refresh-secret');
  expect(c).not.toContain('refresh-secret');expect(unseal(key,'shop-a',c)).toBe('refresh-secret');
  expect(()=>unseal(key,'shop-b',c)).toThrow();expect(()=>unseal(randomBytes(32),'shop-a',c)).toThrow();
  expect(tokenKey(key.toString('base64'))).toEqual(key);expect(tokenKey('bad')).toBeNull();
 });
 it('restricts property and URLs to exact storefront hosts, HTTPS and selected prefix',()=>{
  expect(allowedProperty(property,host)).toBe(true);expect(allowedProperty('sc-domain:other.com',host)).toBe(false);
  for(const u of ['http://'+host,'https://'+host+'.evil.org/','https://evil.org/'+host,'https://user@'+host,'https://'+host+':1234/','https://'+host+'/#x'])expect(validPage(u,host,property)).toBe(false);
  expect(validPage('https://www.'+host+'/en/pages/x',host,property)).toBe(true);
  expect(validPage('https://www.'+host+'/en/pages/x',host,'https://'+host+'/')).toBe(false);
 });
 it('validates bounded filters and builds only read queries',()=>{
  const f=defaultFilters();expect(daysBetween(f.start,f.end)).toBe(28);
  expect(parseFilters(f,host,property)).toEqual(f);
  expect(()=>parseFilters({...f,start:'2000-01-01'},host,property)).toThrow();
  expect(()=>parseFilters({...f,page:'https://example.com'},host,property)).toThrow();
  expect(()=>parseFilters({...f,device:'WATCH'},host,property)).toThrow();
  const b=queryBody({...f,country:'usa',query:'test'},host,['page','query']);
  expect(b.dataState).toBe('final');expect(b.dimensionFilterGroups[0].filters).toHaveLength(3);
  expect(b.dimensionFilterGroups[0].filters[0].expression).toContain('amalficoastartistry\\.com');
 });
 it('keeps missing values distinct and computes weighted totals',()=>{
  const f=defaultFilters();
  expect(total([])).toBeNull();
  const rows=parseRows({rows:[{keys:[f.start],clicks:2,impressions:10,ctr:.2,position:2},{keys:[f.end],clicks:1,impressions:30,ctr:1/30,position:6}]},1);
  expect(total(rows)).toMatchObject({clicks:3,impressions:40,ctr:.075,position:5});
  expect(dateSeries(f,rows)[1].metrics).toBeNull();
  expect(missingDateRanges(f,new Set(dateSeries(f,rows).map(x=>x.day)))[0].end).toBe(f.end);
  expect(()=>parseRows({rows:[{keys:['a'],clicks:3,impressions:2,ctr:1,position:1}]},1)).toThrow();
 });
 it('only emits documented opportunity thresholds and exact country context',()=>{
  const m={clicks:1,impressions:100,ctr:.01,position:10},r={queries:[{keys:['ceramics'],...m}],pairs:[{keys:['https://'+host+'/a','ceramics','usa'],...m},{keys:['https://'+host+'/b','ceramics','usa'],...m}]} as GscReportData;
  expect(opportunities(r).map(x=>x.kind).sort()).toEqual(['LOW_CTR','OVERLAP','POSITION']);
  expect(country3('JP')).toBe('jpn');expect(country3('XX')).toBeNull();
  expect(inspectionResult({inspectionResult:{indexStatusResult:{coverageState:'Blocked',verdict:'FAIL'}}})).toMatchObject({coverageState:'Blocked',verdict:'FAIL'});
 });
});
