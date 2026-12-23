import {describe,it,expect} from 'vitest';
import {extractKeywords,normalizeKeywordRecommendations} from './keyword-intelligence.js';
describe('13C.5 keyword corpus',()=>{
  it('counts exact recurring phrases and distinct fields, excluding URLs, tags and stop words',()=>{
    const rows=extractKeywords(['<p>Ceramica di Vietri, ceramica di Vietri</p> https://test.example/secret','Ceramica di Vietri {{ ignored }}']);
    expect(rows.find(r=>r.term==='ceramica di vietri')).toEqual({term:'ceramica di vietri',occurrences:3,fields:2});
    expect(rows.some(r=>['di','secret','ignored','p'].includes(r.term))).toBe(false);
  });
  it('accepts only observed keyword indices; never trusts AI frequency or invented keywords',()=>{
    const rows=[{term:'ceramica',occurrences:5,fields:2}];
    expect(normalizeKeywordRecommendations([{index:0,reason:'Utile',occurrences:999},{index:0,reason:'Duplicato'},{index:5,reason:'Inventata'}],rows))
      .toEqual([{...rows[0],reason:'Utile'}]);
  });
});
