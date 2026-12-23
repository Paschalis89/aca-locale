import { TranslationExecutorService } from './translation-executor.service.js';

const glossaryRules = [
  {
    id: 'g1',
    glossaryId: 'glossary-1',
    glossaryName: 'Master Glossary',
    sourceTerm: 'ACA',
    targetLocale: '*',
    targetTerm: null,
    ruleType: 'DO_NOT_TRANSLATE' as const,
    caseSensitive: true,
    notes: null,
  },
];

describe('TranslationExecutorService glossary integration', () => {
  it('passes resolved glossary rules to the provider and deterministic validator', async () => {
    const queuedJob = {
      id: 'job-1',
      shopId: 'shop-1',
      sourceLocale: 'en',
      targetLocale: 'it',
      status: 'QUEUED',
      provider: 'OPENAI',
      model: 'test-model',
      fallbackProvider: null,
      fallbackModel: null,
      startedAt: null,
      items: [
        {
          id: 'item-1',
          status: 'PENDING',
          sourceValue: 'ACA ceramic bowl',
          model: 'test-model',
          field: {
            type: 'SINGLE_LINE_TEXT_FIELD',
            key: 'title',
            sourceLocale: 'en',
            resource: {
              resourceType: 'PRODUCT',
              shopifyResourceId: 'gid://shopify/Product/1',
            },
          },
        },
      ],
    };

    const completedJob = {
      ...queuedJob,
      status: 'COMPLETED',
      completedItems: 1,
      failedItems: 0,
    };

    const prisma = {
      translationJob: {
        findFirst: vi.fn()
          .mockResolvedValueOnce(queuedJob)
          .mockResolvedValueOnce(completedJob),
        findUnique: vi.fn().mockResolvedValue({ status: 'RUNNING' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue(completedJob),
      },
      translationJobItem: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      usagePricingProfile: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      translationUsageEvent: {
        create: vi.fn().mockResolvedValue({}),
      },
    } as any;

    const adapter = {
      translate: vi.fn().mockResolvedValue({
        text: 'Ciotola in ceramica ACA',
        provider: 'OPENAI',
        model: 'test-model',
        inputTokens: 10,
        outputTokens: 5,
      }),
    };

    const providers = {
      getProvider: vi.fn(() => adapter),
    } as any;

    const validator = {
      validate: vi.fn(() => ({
        passed: true,
        version: 'deterministic-v2-glossary',
        errorCount: 0,
        warningCount: 0,
        issues: [],
      })),
    } as any;

    const glossary = {
      resolveRulesForText: vi.fn().mockResolvedValue(glossaryRules),
    } as any;

    const service = new TranslationExecutorService(
      prisma,
      providers,
      validator,
      glossary,
    );

    await service.execute('shop-a.myshopify.com', 'job-1');

    expect(glossary.resolveRulesForText).toHaveBeenCalledWith(
      'shop-a.myshopify.com',
      'en',
      'it',
      'ACA ceramic bowl',
    );

    expect(adapter.translate).toHaveBeenCalledWith(
      expect.objectContaining({ glossaryRules }),
    );

    expect(validator.validate).toHaveBeenCalledWith(
      expect.objectContaining({ glossaryRules }),
    );
  });
});

describe('13C.1 quota fallback consent',()=>{
  it.each([
    {consent:false,origin:'MANUAL',automationKey:null,allowed:false},
    {consent:true,origin:'MANUAL',automationKey:null,allowed:true},
    {consent:true,origin:'SHOPIFY_CHANGE',automationKey:'DEEPL_SCAN:1',allowed:false},
  ])('does not silently spend on an alternate provider ($origin, consent=$consent)',async({consent,origin,automationKey,allowed})=>{
    const {DeepLQuotaExceededError}=await import('./deepl-translation.service.js');
    const job={id:'j',shopId:'s',sourceLocale:'it',targetLocale:'en',status:'QUEUED',provider:'DEEPL',fallbackProvider:'OPENAI',fallbackModel:'test',origin,automationKey,items:[
      {id:'i',status:'PENDING',sourceValue:'Ceramica',field:{type:'TEXT',key:'title',resource:{resourceType:'PRODUCT'}}},
      {id:'i2',status:'PENDING',sourceValue:'Pittura',field:{type:'TEXT',key:'title',resource:{resourceType:'PRODUCT'}}}
    ]};
    const prisma={
      translationJob:{findFirst:vi.fn().mockResolvedValue(job),findUnique:vi.fn().mockResolvedValue({status:'RUNNING'}),updateMany:vi.fn().mockResolvedValue({count:1}),update:vi.fn().mockResolvedValue(job)},
      translationJobItem:{updateMany:vi.fn().mockResolvedValue({count:1})},shopSettings:{findUnique:vi.fn().mockResolvedValue({deeplQuotaFallback:consent})},
      usagePricingProfile:{findUnique:vi.fn().mockResolvedValue(null)},translationUsageEvent:{create:vi.fn().mockResolvedValue({})}
    };
    const primary={translate:vi.fn().mockRejectedValue(new DeepLQuotaExceededError())};
    const fallback={translate:vi.fn().mockResolvedValue({text:'Ceramics',provider:'OPENAI',model:'test',inputTokens:10,outputTokens:5})};
    const service=new TranslationExecutorService(prisma as any,{getProvider:(name:string)=>name==='DEEPL'?primary:fallback} as any,
      {validate:()=>({passed:true,version:'test',errorCount:0,warningCount:0,issues:[]})} as any,
      {resolveRulesForText:async()=>[]} as any);
    await service.execute('shop','j');
    expect(fallback.translate).toHaveBeenCalledTimes(allowed?2:0);
    expect(primary.translate).toHaveBeenCalledTimes(allowed?2:1);
    if(!allowed) expect(prisma.translationJobItem.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:'FAILED',errorMessage:expect.stringContaining('DEEPL_QUOTA_EXCEEDED')})}));
  });
});

it('13D.2.2 translates rich text leaves and stores reconstructed Shopify JSON',async()=>{
  const rich=JSON.stringify({type:'root',children:[{type:'paragraph',children:[{type:'text',value:'Ceramica dipinta',bold:true}]}]});
  const resultValue=JSON.stringify({type:'root',children:[{type:'paragraph',children:[{type:'text',value:'Painted ceramics',bold:true}]}]});
  const job={id:'job',shopId:'shop',sourceLocale:'it',targetLocale:'en',status:'QUEUED',provider:'OPENAI',model:'fake',startedAt:null,items:[{id:'item',status:'PENDING',sourceValue:rich,field:{key:'description',type:'RICH_TEXT_FIELD',sourceLocale:'it',resource:{resourceType:'METAOBJECT',shopifyResourceId:'gid://shopify/Metaobject/1'}}}]};
  const prisma={translationJob:{findFirst:vi.fn().mockResolvedValue(job),findUnique:vi.fn().mockResolvedValue({status:'RUNNING'}),updateMany:vi.fn().mockResolvedValue({count:1}),update:vi.fn().mockResolvedValue(job)},
    translationJobItem:{updateMany:vi.fn().mockResolvedValue({count:1})},usagePricingProfile:{findUnique:vi.fn().mockResolvedValue(null)},translationUsageEvent:{create:vi.fn().mockResolvedValue({})}};
  const adapter={translate:vi.fn().mockResolvedValue({text:'<p>Painted ceramics</p>',provider:'OPENAI',model:'fake',inputTokens:10,outputTokens:5})};
  const {TranslationValidatorService}=await import('../translation-validation/translation-validator.service.js');
  const service=new TranslationExecutorService(prisma as any,{getProvider:()=>adapter} as any,new TranslationValidatorService(),{resolveRulesForText:async()=>[]} as any);
  await service.execute('shop.myshopify.com','job');
  expect(adapter.translate).toHaveBeenCalledWith(expect.objectContaining({text:'<p>Ceramica dipinta</p>',contentType:'HTML'}));
  expect(prisma.translationJobItem.updateMany).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({translatedValue:resultValue,status:'VALIDATED'})}));
});
