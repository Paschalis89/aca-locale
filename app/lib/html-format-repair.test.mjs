import test from 'node:test';
import assert from 'node:assert/strict';
import {htmlRepairPlan,initialRepairRanges,applyHtmlRepair} from './html-format-repair.ts';
test('13D.2.2 repair uses original tag order and explicit translated phrase ranges',()=>{
 const source="<p><strong>Amalfi Coast Artistry</strong> è il marketplace curatoriale di <strong>arte e artigianato d'autore della Costiera Amalfitana: ceramiche di Vietri</strong>, pittura, scultura e fotografia.</p>";
 const value='Amalfi Coast Artistry is the curated marketplace for original art and artisan crafts from the Amalfi Coast: Vietri sul Mare ceramics, painting, sculpture, and photography.';
 const plan=htmlRepairPlan(source,value), ranges=initialRepairRanges(plan,value);
 assert.ok(ranges[0]);assert.equal(ranges[1],null);assert.equal(applyHtmlRepair(plan,value,ranges),null);
 const phrase='original art and artisan crafts from the Amalfi Coast: Vietri sul Mare ceramics';
 ranges[1]={start:value.indexOf(phrase),end:value.indexOf(phrase)+phrase.length};
 const result=applyHtmlRepair(plan,value,ranges);
 assert.equal(result,'<p><strong>Amalfi Coast Artistry</strong> is the curated marketplace for <strong>'+phrase+'</strong>, painting, sculpture, and photography.</p>');
 assert.equal(applyHtmlRepair(plan,value,[ranges[1],ranges[0]]),null);
});
test('13D.2.2 complex or already formatted content is not guessed',()=>{
 for(const source of ['<p><a href="/x">Link</a></p>','<p><b><em>X</em></b></p>','<p>X</p><p>Y</p>'])assert.equal(htmlRepairPlan(source,'Example'),null);
 assert.equal(htmlRepairPlan('<p>X</p>','<p>Y</p>'),null);
 assert.equal(applyHtmlRepair(htmlRepairPlan('<p>X</p>','Y & Z'),'Y & Z',[]),'<p>Y &amp; Z</p>');
});
test('13D.2.2 HTML repair leaves user text intact and permits wrapper-only repair',()=>{
 const target='An original work & an exhibit.';
 assert.equal(applyHtmlRepair(htmlRepairPlan('<p>Un’opera.</p>',target),target,[]),'<p>An original work &amp; an exhibit.</p>');
});

test('13D.2.3 captured selection survives focus loss and uses explicit offsets',async()=>{
 const {captureRepairRange,assignRepairRange}=await import('./html-format-repair.ts');
 const target='original art; ceramics; ceramics';
 const saved=captureRepairRange(target,0,12);
 assert.deepEqual(saved,{start:0,end:12});
 assert.equal(captureRepairRange(target,12,12),null);
 const first=assignRepairRange(target,[null,null],0,saved);
 assert.deepEqual(first,[{start:0,end:12},null]);
 const second=assignRepairRange(target,first,1,captureRepairRange(target,14,22));
 assert.deepEqual(second,[{start:0,end:12},{start:14,end:22}]);
 assert.equal(assignRepairRange(target,second,0,{start:14,end:22}),null);
 assert.equal(assignRepairRange(target,second,1,null),null);
});
test('13D.2.3 exact phrase input refuses missing or repeated phrases',async()=>{
 const {findRepairPhrase}=await import('./html-format-repair.ts');
 const target='original art and artisan crafts from the Amalfi Coast: Vietri sul Mare ceramics';
 assert.deepEqual(findRepairPhrase(target,'Vietri sul Mare ceramics'),{start:target.indexOf('Vietri'),end:target.length});
 assert.equal(findRepairPhrase('art and art','art'),null);
 assert.equal(findRepairPhrase(target,'wrong text'),null);
 assert.equal(findRepairPhrase(target,' '),null);
});
