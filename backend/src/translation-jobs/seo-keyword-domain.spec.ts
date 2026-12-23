import {describe,expect,it} from 'vitest';
import {keywordCoverage,occurrences,parseKeywords,parseScope,parseSelection,parseStrategyReply,primaryOverlaps,type StrategyResource} from './seo-keyword-domain.js';
const k={phrase:'Vietri ceramics',role:'PRIMARY' as const,intent:'COMMERCIAL' as const};
describe('13D.4 editorial keyword domain',()=>{
 it('isolates explicit geographic scope, accepts Japan and US, rejects unknown and invalid ids',()=>{
  expect(parseScope({locale:'en',country:'US',marketId:''})).toEqual({locale:'en',country:'US',marketId:''});
  expect(parseScope({locale:'ja',country:'JP',marketId:'market_1'}).country).toBe('JP');
  for(const scope of [{locale:'en',country:'ZZ',marketId:''},{locale:'en',country:'us',marketId:''},{locale:'en',country:'US',marketId:'../wrong'},{locale:'../en',country:'US',marketId:''}])expect(()=>parseScope(scope)).toThrow();
 });
 it('requires exactly one primary, canonical unique phrases, valid intents and bounds',()=>{
  expect(parseKeywords([{...k,phrase:'  Vietri   ceramics '}])).toEqual([k]);
  expect(parseKeywords([],true)).toEqual([]);
  for(const list of [[{...k,role:'SECONDARY'}],[k,{...k,phrase:' Ｖｉｅｔｒｉ ceramics ',role:'SECONDARY'}],[k,{...k,phrase:'other'}],[{...k,intent:'OTHER'}],[{...k,phrase:'<script>'}],[{...k,phrase:'!!!'}]])expect(()=>parseKeywords(list)).toThrow();
  expect(parseSelection(['b','a'])).toEqual(['a','b']);
  for(const ids of [[],['a','a'],Array.from({length:11},(_,i)=>'id-'+i),['/bad']])expect(()=>parseSelection(ids)).toThrow();
 });
 it('literal current-only coverage and heuristic repetition including Japanese; no matching substring of English word',()=>{
  expect(occurrences('ceramics Ceramic ceramics, ceramicist','ceramic')).toBe(1);
  expect(occurrences('陶器と陶器','陶器')).toBe(2);
  expect(occurrences('A+B and A+B','A+B')).toBe(2);
  const r:StrategyResource={id:'a',gid:'gid',title:'Title',type:'PRODUCT',fields:[{key:'title',source:'Orig',target:'Vietri ceramics / Vietri ceramics / Vietri ceramics',status:'TRANSLATED',digest:'1'},{key:'description',source:'Orig',target:'Vietri ceramics',status:'OUTDATED',digest:'2'}]};
  expect(keywordCoverage(r,[k])[0]).toMatchObject({occurrences:3,checkedFields:1,potentialRepetition:true,fields:['title']});
  expect(keywordCoverage({...r,fields:r.fields.slice(1)},[k])[0]).toMatchObject({occurrences:0,checkedFields:0});
 });
 it('flags only exact normalized primary overlaps across distinct resources',()=>{
  expect(primaryOverlaps([{resourceId:'a',keywords:[k]},{resourceId:'b',keywords:[{...k,phrase:'VIETRI CERAMICS'}]},{resourceId:'c',keywords:[{...k,role:'SECONDARY'}]}])).toEqual([{phrase:k.phrase,resourceIds:['a','b']}]);
 });
 it('strictly validates provider response mapping and report ids, drops unsupported metrics',()=>{
  const report={resources:[{resourceId:'a',priority:'HIGH',reason:'Motivo',action:'Azione',keywords:[k],volume:1234}],clusters:[{name:'Ceramica',reason:'Tema',resourceIds:['a']}],gaps:[{topic:'Guida',reason:'Ipotesi',priority:'LOW'}]};
  expect(parseStrategyReply(JSON.stringify(report),['a']).resources[0]).not.toHaveProperty('volume');
  expect(()=>parseStrategyReply(JSON.stringify(report),['b'])).toThrow();
  expect(()=>parseStrategyReply(JSON.stringify({...report,clusters:[{...report.clusters[0],resourceIds:['other']}]}),['a'])).toThrow();
  expect(()=>parseStrategyReply(JSON.stringify({...report,resources:[...report.resources,...report.resources]}),['a','b'])).toThrow();
 });
});
