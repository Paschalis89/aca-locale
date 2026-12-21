import {describe,it,expect,vi} from 'vitest';
import {ConflictException} from '@nestjs/common';
import {TranslationPublicationService} from './translation-publication.service.js';
import {TranslationValidatorService} from '../translation-validation/translation-validator.service.js';
import {guidedGlossaryReview} from '../translation-validation/guided-glossary-review.js';
import type {TranslationValidationInput} from '../translation-validation/translation-validation.types.js';

describe('12R manual exception publication preparation',()=>{
  const domain='shop.myshopify.com', jobId='job-1',itemId='item-1';
  const rule={id:'g1',glossaryId:'g',glossaryName:'Master',sourceTerm:'Vietri',targetTerm:'Vietri sul Mare, Italy',targetLocale:'en',ruleType:'PREFERRED_TRANSLATION' as const,caseSensitive:false,notes:null};
  const validator=new TranslationValidatorService();
  const input:TranslationValidationInput={sourceValue:'Vietri',translatedValue:'Vietri ceramics',sourceLocale:'it',targetLocale:'en',contentType:'TEXT',resourceType:'ARTICLE',fieldKey:'title',glossaryRules:[rule],includeGuidance:true};
  const identity=JSON.stringify(['standard',domain,jobId,itemId]);
  const check=guidedGlossaryReview(input,validator.validate(input),'scope',undefined,'reviewer',identity);
  const approved=guidedGlossaryReview(input,validator.validate(input),'scope',{snapshot:check.guidance!.snapshot,decisions:[{groupId:check.guidance!.groups[0].id,all:true,reason:'Product name'}]},'reviewer',identity);
  function fixture(){
    const item={id:itemId,jobId,status:'APPROVED',sourceValue:input.sourceValue,sourceDigest:'digest',approvedValue:input.translatedValue,
      validationIssues:approved.issues,humanReviewedAt:new Date(),regeneratedFromItemId:null,
      job:{sourceLocale:'it',targetLocale:'en',shopId:'shop'},
      field:{sourceDigest:'digest',sourceValue:input.sourceValue,type:'TEXT',key:'title',resource:{resourceType:'ARTICLE',shopifyResourceId:'gid://shopify/Article/1'}}};
    const prisma={translationJobItem:{findFirst:vi.fn().mockResolvedValue(item)}};
    const glossary={resolveRulesForText:vi.fn().mockResolvedValue([rule])};
    const service=new TranslationPublicationService(prisma as any,glossary as any,validator);
    return {item,glossary,service};
  }
  it('prepares exact approved value on explicit human path without writing',async()=>{
    const {service}=fixture();
    expect(approved.passed).toBe(true);
    await expect(service.prepare(domain,jobId,itemId)).resolves.toMatchObject({alreadyPublished:false,value:input.translatedValue});
  });
  it('blocks automated claim and invalidated glossary or target',async()=>{
    const {service,glossary,item}=fixture();
    await expect(service.prepare(domain,jobId,itemId,'claim')).rejects.toBeInstanceOf(ConflictException);
    glossary.resolveRulesForText.mockResolvedValue([{...rule,notes:'New note'}]);
    await expect(service.prepare(domain,jobId,itemId)).rejects.toBeInstanceOf(ConflictException);
    glossary.resolveRulesForText.mockResolvedValue([rule]);
    item.approvedValue+=' edited';
    await expect(service.prepare(domain,jobId,itemId)).rejects.toBeInstanceOf(ConflictException);
  });
});
