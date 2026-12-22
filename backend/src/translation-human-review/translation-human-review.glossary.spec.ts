import { TranslationHumanReviewService } from './translation-human-review.service.js';

const glossaryRules = [
  {
    id: 'g1',
    glossaryId: 'glossary-1',
    glossaryName: 'Master Glossary',
    sourceTerm: 'Handmade',
    targetLocale: 'it',
    targetTerm: 'Fatto a mano',
    ruleType: 'PREFERRED_TRANSLATION' as const,
    caseSensitive: false,
    notes: null,
  },
];

describe('TranslationHumanReviewService glossary integration', () => {
  it('revalidates a human-edited value against the active glossary', async () => {
    const item = {
      id: 'item-1',
      jobId: 'job-1',
      fieldId: 'field-1',
      status: 'VALIDATED',
      sourceValue: 'Handmade bowl',
      translatedValue: 'Ciotola fatta a mano',
      job: {
        id: 'job-1',
        shopId: 'shop-1',
        sourceLocale: 'en',
        targetLocale: 'it',
        status: 'COMPLETED',
        provider: 'DEEPL',
        model: null,
        fallbackProvider: null,
        fallbackModel: null,
        reviewProvider: 'ANTHROPIC',
        reviewModel: 'test-model',
      },
      field: {
        key: 'title',
        type: 'SINGLE_LINE_TEXT_FIELD',
        sourceLocale: 'en',
        resource: {
          resourceType: 'PRODUCT',
          shopifyResourceId: 'gid://shopify/Product/1',
        },
      },
    };

    const prisma = {
      translationJobItem: {
        findFirst: vi.fn().mockResolvedValue(item),
        update: vi.fn().mockResolvedValue({ ...item, status: 'APPROVED' }),
      },
    } as any;

    const validator = {
      validate: vi.fn().mockReturnValue({
        passed: true,
        version: 'deterministic-v2-glossary',
        errorCount: 0,
        warningCount: 0,
        issues: [],
      }),
    } as any;

    const glossary = {
      resolveRulesForText: vi.fn().mockResolvedValue(glossaryRules),
    } as any;

    const service = new TranslationHumanReviewService(
      prisma,
      validator,
      glossary,
    );

    await service.approve(
      'shop-a.myshopify.com',
      'job-1',
      'item-1',
      { approvedValue: 'Ciotola fatta a mano' } as any,
    );

    expect(validator.validate).toHaveBeenCalledWith(
      expect.objectContaining({ glossaryRules }),
    );
  });
});

describe('manual reopened approval',()=>{
  it('records technical validation of the new approved value, without publication',async()=>{
    const item={id:'new',status:'NEEDS_REVIEW',translatedValue:'Old EN',sourceValue:'IT',regeneratedFromItemId:'old',provider:null,updatedAt:new Date(),job:{sourceLocale:'it',targetLocale:'en'},field:{type:'TEXT',key:'title',resource:{resourceType:'PRODUCT'}}};
    const prisma={translationJobItem:{findFirst:vi.fn().mockResolvedValue(item),update:vi.fn().mockResolvedValue({status:'APPROVED'})}};
    const validator={validate:vi.fn().mockReturnValue({passed:true,version:'v',errorCount:0,warningCount:0,issues:[]})};
    const service=new TranslationHumanReviewService(prisma as any,validator as any);
    await service.approve('test.myshopify.com','job','new',{approvedValue:'New EN'});
    expect(validator.validate).toHaveBeenCalledWith(expect.objectContaining({translatedValue:'New EN'}));
    const data=prisma.translationJobItem.update.mock.calls[0][0].data;
    expect(data).toMatchObject({status:'APPROVED',approvedValue:'New EN',validationPassed:true,validationVersion:'v'});
    expect(data).not.toHaveProperty('publishedAt');
  });
});

describe('12Q current editor check',()=>{
  const item={id:'i',status:'NEEDS_REVIEW',translatedValue:'Old EN',sourceValue:'IT',updatedAt:new Date(),job:{sourceLocale:'it',targetLocale:'en'},field:{type:'TEXT',key:'title',resource:{resourceType:'PRODUCT'}}};
  it('checks exact editor value with current glossary and performs no mutation',async()=>{
    const prisma={translationJobItem:{findFirst:vi.fn().mockResolvedValue(item),update:vi.fn()}};
    const validation={passed:false,version:'v',errorCount:1,warningCount:0,issues:[{code:'GLOSSARY_REQUIRED_TERM_MISSING'}]};
    const validator={validate:vi.fn().mockReturnValue(validation)};
    const glossary={resolveRulesForText:vi.fn().mockResolvedValue([])};
    const service=new TranslationHumanReviewService(prisma as any,validator as any,glossary as any);
    expect(await service.check('shop.myshopify.com','job','i',{approvedValue:'New edit'})).toEqual({...validation,glossaryMarks:[]});
    expect(validator.validate).toHaveBeenCalledWith(expect.objectContaining({sourceValue:'IT',translatedValue:'New edit',glossaryRules:[]}));
    expect(glossary.resolveRulesForText).toHaveBeenCalledWith('shop.myshopify.com','it','en','IT');
    expect(prisma.translationJobItem.update).not.toHaveBeenCalled();
    await expect(service.approve('shop.myshopify.com','job','i',{approvedValue:'New edit'})).rejects.toThrow();
    expect(prisma.translationJobItem.update).not.toHaveBeenCalled();
  });
  it('persists fresh validation for a corrected ordinary proposal on approval',async()=>{
    const prisma={translationJobItem:{findFirst:vi.fn().mockResolvedValue({...item,provider:'DEEPL'}),update:vi.fn().mockResolvedValue({status:'APPROVED'})}};
    const validator={validate:vi.fn().mockReturnValue({passed:true,version:'v6',errorCount:0,warningCount:1,issues:[]})};
    const service=new TranslationHumanReviewService(prisma as any,validator as any);
    await service.approve('shop.myshopify.com','job','i',{approvedValue:'New edit'});
    const data=prisma.translationJobItem.update.mock.calls[0][0].data;
    expect(data).toMatchObject({status:'APPROVED',approvedValue:'New edit',validationPassed:true,validationVersion:'v6',validationWarnings:1});
    expect(data).not.toHaveProperty('publishedAt');
  });
});

describe('12R authenticated manual exceptions',()=>{
  it('stores the exception audit only on explicit approval; stale or missing packet cannot approve',async()=>{
    const {TranslationValidatorService}=await import('../translation-validation/translation-validator.service.js');
    const item={id:'i',jobId:'job',status:'NEEDS_REVIEW',translatedValue:'Ciotola',sourceValue:'Handmade bowl',updatedAt:new Date(),job:{sourceLocale:'en',targetLocale:'it'},field:{type:'TEXT',key:'title',resource:{resourceType:'PRODUCT'}}};
    const prisma={translationJobItem:{findFirst:vi.fn().mockResolvedValue(item),update:vi.fn().mockResolvedValue({status:'APPROVED'})}};
    const glossary={resolveRulesForText:vi.fn().mockResolvedValue(glossaryRules)};
    const service=new TranslationHumanReviewService(prisma as any,new TranslationValidatorService(),glossary as any);
    const checked=await service.check('shop.myshopify.com','job','i',{approvedValue:'Ciotola'},'user-1');
    const p=checked.guidance!;
    expect(p.groups[0].missingCount).toBe(1);expect(prisma.translationJobItem.update).not.toHaveBeenCalled();
    const glossaryExceptions={snapshot:p.snapshot,decisions:[{groupId:p.groups[0].id,all:true,reason:'Titolo editoriale'}]};
    await expect(service.approve('shop.myshopify.com','job','i',{approvedValue:'Ciotola'},'user-1')).rejects.toThrow();
    await expect(service.approve('shop.myshopify.com','job','i',{approvedValue:'Ciotola modificata',glossaryExceptions},'user-1')).rejects.toThrow();
    await expect(service.approve('shop.myshopify.com','job','i',{approvedValue:'Ciotola',glossaryExceptions},'user-2')).rejects.toThrow();
    expect(prisma.translationJobItem.update).not.toHaveBeenCalled();
    await service.approve('shop.myshopify.com','job','i',{approvedValue:'Ciotola',glossaryExceptions},'user-1');
    const data=prisma.translationJobItem.update.mock.calls[0][0].data;
    expect(data).toMatchObject({status:'APPROVED',validationPassed:true,validationErrors:0,humanReviewedAt:expect.any(Date)});
    expect(data.validationIssues).toContainEqual(expect.objectContaining({code:'GLOSSARY_MANUAL_EXCEPTION',manualException:expect.objectContaining({count:1,reviewerId:'user-1'})}));
    expect(data).not.toHaveProperty('publishedAt');
  });
});
