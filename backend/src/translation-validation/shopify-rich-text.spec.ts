import {describe,it,expect} from 'vitest';
import {richTextProjection,restoreRichTextProjection,richTextStructureMatches} from './shopify-rich-text.js';
import {TranslationValidatorService} from './translation-validator.service.js';
import {metaobjectJobFieldEligible} from '../translation-jobs/metaobject-job-fields.js';
const source=JSON.stringify({type:'root',children:[{type:'paragraph',children:[{type:'text',value:'Ceramica & pittura',bold:true},{type:'link',url:'https://shop.invalid/art',children:[{type:'text',value:'Scopri'}]},{type:'text',value:' '}]}]});
const translated=restoreRichTextProjection(source,'<p>Ceramics &amp; painting</p><p>Explore</p>');
describe('13D.2.2 scoped editorial fields and rich text structure',()=>{
 it('excludes technical, arbitrary, empty and unsupported fields',()=>{
   for(const key of ['title','short_description','seo_title','seo_description'])expect(metaobjectJobFieldEligible({key,type:'SINGLE_LINE_TEXT_FIELD',sourceValue:'Ceramica'})).toBe(true);
   for(const key of ['hero_image','status','ticketing_type','unexpected'])expect(metaobjectJobFieldEligible({key,type:'SINGLE_LINE_TEXT_FIELD',sourceValue:'Ceramica'})).toBe(false);
   expect(metaobjectJobFieldEligible({key:'title',type:'TEXT',sourceValue:'gid://shopify/MediaImage/123'})).toBe(false);
   expect(metaobjectJobFieldEligible({key:'description',type:'RICH_TEXT_FIELD',sourceValue:source})).toBe(true);
   expect(metaobjectJobFieldEligible({key:'description',type:'RICH_TEXT_FIELD',sourceValue:'{"type":"root","children":[{"type":"unknown"}]}'})).toBe(false);
 });
 it('projects only text; keeps metadata, links, blank leaves and bold',()=>{
   expect(richTextProjection(source)).toBe('<p>Ceramica &amp; pittura</p><p>Scopri</p>');
   expect(richTextStructureMatches(source,translated)).toBe(true);
   expect(JSON.parse(translated).children[0].children).toEqual([{type:'text',value:'Ceramics & painting',bold:true},{type:'link',url:'https://shop.invalid/art',children:[{type:'text',value:'Explore'}]},{type:'text',value:' '}]);
   for(const invalid of ['Ceramics','<p>Ceramics</p>','<p>Ceramics</p><p><strong>Explore</strong></p>','<p>Ceramics</p><p> </p>'])expect(()=>restoreRichTextProjection(source,invalid)).toThrow();
 });
 it('blocks structural changes in review and publishing validation',()=>{
   const validate=(translatedValue:string)=>new TranslationValidatorService().validate({sourceValue:source,translatedValue,sourceLocale:'it',targetLocale:'en',contentType:'RICH_TEXT_FIELD',resourceType:'METAOBJECT'});
   expect(validate(translated).passed).toBe(true);
   for(const value of ['Ceramics',translated.replace('"bold":true','"bold":false'),translated.replace('shop.invalid/art','shop.invalid/other')]){
    expect(validate(value).issues).toEqual(expect.arrayContaining([expect.objectContaining({code:'RICH_TEXT_STRUCTURE_MISMATCH',severity:'ERROR'})]));
   }
 });
});
it('still blocks historical plain text against the newly formatted theme source',()=>{
 const sourceValue="<p><strong>Amalfi Coast Artistry</strong> è il marketplace curatoriale di <strong>arte e artigianato d'autore della Costiera Amalfitana: ceramiche di Vietri</strong>, pittura, scultura e fotografia.</p>";
 const translatedValue="Amalfi Coast Artistry is the curated marketplace for original art and artisan crafts from the Amalfi Coast: Vietri sul Mare ceramics, painting, sculpture, and photography.";
 const validate=(value:string)=>new TranslationValidatorService().validate({sourceValue,translatedValue:value,sourceLocale:'it',targetLocale:'en',contentType:'HTML'});
 expect(validate(translatedValue).issues).toEqual(expect.arrayContaining([expect.objectContaining({code:'HTML_STRUCTURE_MISMATCH',severity:'ERROR',actual:[]})]));
 expect(validate('<p><strong>Amalfi Coast Artistry</strong> is the curated marketplace for <strong>original art and artisan crafts from the Amalfi Coast: Vietri sul Mare ceramics</strong>, painting, sculpture, and photography.</p>').passed).toBe(true);
});
