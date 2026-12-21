import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {revisionTargetMatches} from './manual-revision-publication.server.ts';
const hash=v=>createHash('sha256').update(v).digest('hex');
const row=(value,market=null,outdated=false)=>({key:'title',locale:'en',value,market,outdated});
test('reopened publication verifies previous live global target and ignores market overrides',()=>{
  assert.equal(revisionTargetMatches(hash('Old'),[row('Old'),row('Market',{id:'1'})],'title','en','New'),true);
  assert.equal(revisionTargetMatches(hash('Old'),[row('External')],'title','en','New'),false);
  assert.equal(revisionTargetMatches(hash('Old'),[row('New')],'title','en','New'),true);
  assert.equal(revisionTargetMatches(hash('Old'),[],'title','en','New'),false);
  assert.equal(revisionTargetMatches(null,[row('Market',{id:'1'})],'title','en','New'),true);
  assert.equal(revisionTargetMatches(null,[row('External')],'title','en','New'),false);
  assert.equal(revisionTargetMatches(hash('Old'),[row('Old'),row('Old')],'title','en','New'),false);
  assert.equal(revisionTargetMatches(null,null,'title','en','New'),false);
});
