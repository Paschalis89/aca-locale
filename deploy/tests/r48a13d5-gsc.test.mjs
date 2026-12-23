import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
const read=p=>file(new URL('../../'+p,import.meta.url),'utf8');
test('13D.5 scopes Search Console exclusively to a read-only OAuth grant and fixed endpoints',()=>{
 const google=read('backend/src/translation-jobs/gsc-google.ts'),domain=read('backend/src/translation-jobs/gsc-domain.ts'),svc=read('backend/src/translation-jobs/gsc.service.ts');
 assert.match(domain,/https:\/\/www\.googleapis\.com\/auth\/webmasters\.readonly/);
 assert.match(svc,/code_challenge_method:'S256'/);
 assert.match(svc,/status:'CONSUMED',verifierCipher:''/);
 assert.match(google,/redirect:'error'/);
 assert.doesNotMatch(google,/indexing\.googleapis|method:'PUT'|method:'DELETE'/);
 assert.match(domain,/createCipheriv\('aes-256-gcm'/);
 assert.match(svc,/pg_advisory_xact_lock/);
});
test('13D.5 proxy and callbacks are separated, with explicit controls and no automatic AI',()=>{
 const at=read('backend/src/translation-jobs/gsc.controller.ts'),proxy=read('app/routes/api.backend.gsc.ts'),oauth=read('app/lib/gsc-oauth.server.ts'),ui=read('app/lib/gsc-studio.tsx'),advisor=read('backend/src/translation-jobs/seo-advisor.service.ts');
 assert.match(at,/@UseGuards\(ShopifyAuthGuard\)/);
 assert.match(at,/@UseGuards\(InternalAuthGuard\)/);
 assert.match(proxy,/Missing Shopify ID token/);
 assert.match(oauth,/Secure; HttpOnly; SameSite=Lax/);
 assert.match(oauth,/frame-ancestors 'none'/);
 assert.match(ui,/view=resource/);
 assert.match(ui,/action:"inspect"/);
 assert.match(advisor,/body\.useGsc===true&&!c\.googleContext/);
 assert.match(advisor,/confirmProviderUsage/);
 assert.match(read('app/lib/seo-studio.tsx'),/tab==="gsc"/);
 assert.match(read('app/routes/app._index.tsx'),/settingsSection==="integrations"/);
});
test('13D.5 migration adds only six new tables plus indexes and their shop foreign keys',()=>{
 const sql=read('backend/prisma/migrations/20261223233000_gsc_readonly/migration.sql');
 assert.equal([...sql.matchAll(/CREATE TABLE "Gsc/g)].length,6);
 assert.doesNotMatch(sql,/DROP |TRUNCATE |DELETE FROM|ALTER TYPE|ALTER TABLE "(?!Gsc)/);
 assert.match(sql,/DEFAULT false/);
 const compose=read('docker-compose.production.yml');
 assert.match(compose,/GSC_TOKEN_KEY: \$\{GSC_TOKEN_KEY:-\}/);
});
