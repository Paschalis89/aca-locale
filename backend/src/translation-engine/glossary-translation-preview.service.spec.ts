import { GlossaryTranslationPreviewService } from './glossary-translation-preview.service.js';

function setup() {
  const events={count:vi.fn().mockResolvedValue(0),create:vi.fn().mockResolvedValue({id:'usage-1'}),update:vi.fn().mockResolvedValue({})};
  const tx={
    $queryRaw:vi.fn().mockResolvedValue([]),translationUsageEvent:events,
    usagePricingProfile:{findUnique:vi.fn().mockResolvedValue({rules:{'DEEPL:*':{charactersPerMillionUsd:25}},version:3})},
  };
  const prisma={
    shop:{findUnique:vi.fn().mockResolvedValue({id:'shop-a',status:'ACTIVE',sourceLocale:'it'})},
    shopLanguage:{findMany:vi.fn().mockResolvedValue([{language:{locale:'en'}}])},
    $transaction:vi.fn().mockImplementation(async (fn:any)=>fn(tx)),translationUsageEvent:events,
  };
  const glossary={resolveRulesForText:vi.fn().mockResolvedValue([])};
  const deepl={translate:vi.fn().mockResolvedValue({text:'Hand-painted plate',billedCharacters:16})};
  const validation={passed:true,warningCount:0,errorCount:0,issues:[]};
  const validator={validate:vi.fn().mockReturnValue(validation)};
  const service=new GlossaryTranslationPreviewService(prisma as any,glossary as any,deepl as any,validator as any);
  const input={sourceValue:'Piatto dipinto a mano',targetLocale:'en',confirmProviderUsage:true};
  return {service,prisma,events,tx,glossary,deepl,validator,input,validation};
}

describe('Real glossary preview',()=>{
  it('reserves usage before one provider call and accounts for actual billed characters',async()=>{
    const s=setup();
    const result=await s.service.translate('shop-a.myshopify.com',s.input);
    expect(s.prisma.shop.findUnique).toHaveBeenCalledWith(expect.objectContaining({where:{shopifyDomain:'shop-a.myshopify.com'}}));
    expect(s.prisma.shopLanguage.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{shopId:'shop-a',primary:false}}));
    expect(s.glossary.resolveRulesForText).toHaveBeenCalledWith('shop-a.myshopify.com','it','en',s.input.sourceValue);
    expect(s.events.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({shopId:'shop-a',stage:'GLOSSARY_PREVIEW',usageKnown:false})}));
    expect(s.events.create.mock.invocationCallOrder[0]).toBeLessThan(s.deepl.translate.mock.invocationCallOrder[0]);
    expect(s.deepl.translate).toHaveBeenCalledTimes(1);
    expect(s.events.update).toHaveBeenCalledWith({where:{id:'usage-1'},data:expect.objectContaining({success:true,usageKnown:true,billedCharacters:16,estimatedCostMicrousd:400,pricingVersion:'3'})});
    expect(result).toMatchObject({text:'Hand-painted plate',provider:'DEEPL',billedCharacters:16,usageRecorded:true,validation:s.validation});
  });
  it('rejects without confirmation, over-limit, HTML, and unauthorized target before billing',async()=>{
    const s=setup();
    for(const input of [{...s.input,confirmProviderUsage:false},{...s.input,sourceValue:'a'.repeat(2001)},{...s.input,sourceValue:'<p>Text</p>'},{...s.input,targetLocale:'ja'},{...s.input,targetLocale:'it'}]) {
      await expect(s.service.translate('shop-a.myshopify.com',input)).rejects.toThrow();
    }
    expect(s.deepl.translate).not.toHaveBeenCalled();
    expect(s.events.create).not.toHaveBeenCalled();
  });
  it('blocks on rate limit or unavailable ledger',async()=>{
    const s=setup();
    s.events.count.mockResolvedValue(50);
    await expect(s.service.translate('shop-a.myshopify.com',s.input)).rejects.toThrow(/GLOSSARY_PREVIEW_RATE_LIMIT/);
    s.events.count.mockResolvedValue(0);
    s.events.create.mockRejectedValue(new Error('db unavailable'));
    await expect(s.service.translate('shop-a.myshopify.com',s.input)).rejects.toThrow();
    expect(s.deepl.translate).not.toHaveBeenCalled();
  });
  it('never retries a provider failure, keeps usage explicitly unknown',async()=>{
    const s=setup();
    s.deepl.translate.mockRejectedValue(new Error('private provider details'));
    await expect(s.service.translate('shop-a.myshopify.com',s.input)).rejects.toThrow(/GLOSSARY_PREVIEW_PROVIDER_FAILED/);
    expect(s.deepl.translate).toHaveBeenCalledTimes(1);
    expect(s.events.update).toHaveBeenCalledWith({where:{id:'usage-1'},data:{errorMessage:'GLOSSARY_PREVIEW_PROVIDER_FAILED'}});
  });
  it('does not imply zero cost when the provider omits usage',async()=>{
    const s=setup();
    s.deepl.translate.mockResolvedValue({text:'Hand-painted plate'});
    const result=await s.service.translate('shop-a.myshopify.com',s.input);
    expect(result.billedCharacters).toBeNull();
    expect(result.estimatedCostUsd).toBeNull();
    expect(s.events.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({success:true,usageKnown:false,estimatedCostMicrousd:null})}));
  });
  it('returns a successful translation if usage update fails, without a second paid request',async()=>{
    const s=setup();
    s.events.update.mockRejectedValue(new Error('db unavailable'));
    const result=await s.service.translate('shop-a.myshopify.com',s.input);
    expect(result.usageRecorded).toBe(false);
    expect(s.deepl.translate).toHaveBeenCalledTimes(1);
  });
});
