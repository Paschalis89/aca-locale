import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('unverified quota scope never exposes derived remaining or threshold',()=>{
 const s=read('backend/src/ai/provider-quota.service.ts');
 assert.match(s,/used: quota.used, limit: quota.limit, period: 'UNVERIFIED'/);
 const ui=read('app/routes/app._index.tsx');
 assert.doesNotMatch(ui,/p\.quota\.(remaining|percent|threshold)/);
 assert.match(ui,/Periodo della quota non verificato/);
 assert.match(ui,/aca-quota-card/);
});
