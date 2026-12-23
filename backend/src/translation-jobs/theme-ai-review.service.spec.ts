import { ThemeAiReviewService } from './theme-ai-review.service.js';
const field={key:'title',sourceValue:'Ceramica',translatedValue:'Ceramic',itemStatus:'NEEDS_REVIEW',reviewRevision:'r1'};
const draft={id:'d1',status:'NEEDS_REVIEW',sourceLocale:'it',targetLocale:'en',resourceType:'ONLINE_STORE_THEME_JSON_TEMPLATE',selectedFields:[field],updatedAt:new Date()};
function setup(){
  const pristine=structuredClone(draft);
  const prisma={shop:{findUnique:vi.fn().mockResolvedValue({id:'s',aiConfiguration:{reviewProvider:'OPENAI',reviewModel:'model'}})},
    themeTranslationDraft:{findFirst:vi.fn().mockResolvedValue(pristine),updateMany:vi.fn().mockResolvedValue({count:1})},
    translationWorkspaceEvent:{findFirst:vi.fn().mockResolvedValue(null)},usagePricingProfile:{findUnique:vi.fn().mockResolvedValue(null)},
    translationUsageEvent:{create:vi.fn().mockResolvedValue({})}};
  const glossary={resolveRulesForText:vi.fn().mockResolvedValue([])};
  const validator={validate:vi.fn().mockReturnValue({passed:true,issues:[]})};
  const reviewer={review:vi.fn().mockResolvedValue({score:85,issues:[],context:{totalOccurrences:0,complete:true,requiresHumanReview:false,rows:[]},suggestedTranslation:'Ceramics',suggestedScore:96,inputTokens:10,outputTokens:20,provider:'OPENAI',model:'model'})};
  return {prisma,glossary,validator,reviewer,service:new ThemeAiReviewService(prisma as any,glossary as any,validator as any,reviewer as any)};
}
describe('Theme contextual AI review',()=>{
  it('records token use and saves suggestion separately without approving',async()=>{
    const {service,prisma}=setup();
    const result=await service.run('shop','d1',{key:'title',revision:'r1',confirm:true});
    expect(result.suggestedTranslation).toBe('Ceramics');
    expect(prisma.translationUsageEvent.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({stage:'AI_REVIEW',inputTokens:10,outputTokens:20})}));
    expect(prisma.themeTranslationDraft.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({status:'NEEDS_REVIEW',selectedFields:[expect.objectContaining({translatedValue:'Ceramic',itemStatus:'NEEDS_REVIEW'})]})}));
  });
  it('does not call AI without confirmation or when draft revision has changed',async()=>{
    const {service,reviewer}=setup();
    await expect(service.run('shop','d1',{key:'title',revision:'r1',confirm:false})).rejects.toThrow();
    await expect(service.run('shop','d1',{key:'title',revision:'old',confirm:true})).rejects.toThrow();
    expect(reviewer.review).not.toHaveBeenCalled();
  });
  it('does not call AI while structural issues are unresolved',async()=>{
    const {service,reviewer,validator}=setup();
    validator.validate.mockReturnValue({passed:false,issues:[{code:'HTML_MISMATCH',severity:'ERROR'}]});
    await expect(service.run('shop','d1',{key:'title',revision:'r1',confirm:true})).rejects.toThrow();
    expect(reviewer.review).not.toHaveBeenCalled();
  });
});

describe('13C.1 automatic theme AI consent',()=>{
  const enable=(f:ReturnType<typeof setup>,onOpen:boolean)=>f.prisma.shop.findUnique.mockResolvedValue({
    id:'s',status:'ACTIVE',settings:{enableThemeAiReview:true,aiReviewOnOpen:onOpen},
    aiConfiguration:{reviewProvider:'OPENAI',reviewModel:'model'}
  });
  const auto={key:'title',revision:'r1',automatic:true,onOpen:true};
  it('does not spend without consent, then saves once per version without changing the translated content',async()=>{
    const f=setup();
    expect(await f.service.run('shop','d1',auto)).toBeNull();
    enable(f,false);
    expect(await f.service.run('shop','d1',auto)).toBeNull();
    expect(f.reviewer.review).not.toHaveBeenCalled();
    enable(f,true);
    expect(await f.service.run('shop','d1',auto)).toMatchObject({automatic:true,suggestedTranslation:'Ceramics'});
    expect(await f.service.run('shop','d1',auto)).toBeNull();
    expect(f.reviewer.review).toHaveBeenCalledOnce();
    expect(f.prisma.themeTranslationDraft.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({status:'NEEDS_REVIEW',selectedFields:[expect.objectContaining({translatedValue:'Ceramic',aiAutoAttemptRevision:'r1'})]})}));
  });
  it.each(['active','discardHistory'])('opening saved %s observations does not spend even with a mismatched revision',async where=>{
    const f=setup();enable(f,true);
    const snapshot={revision:'old',reviewedAt:'2026-12-23T09:00:00Z',issues:[{message:'Testo già analizzato'}]};
    const stored=await f.prisma.themeTranslationDraft.findFirst();
    Object.assign(stored.selectedFields[0],where==='active'?{aiReview:snapshot}:{discardHistory:[{aiReview:snapshot}]});
    expect(await f.service.run('shop','d1',auto)).toBeNull();
    expect(f.reviewer.review).not.toHaveBeenCalled();
    expect(f.prisma.translationUsageEvent.create).not.toHaveBeenCalled();
    expect(await f.service.run('shop','d1',{key:'title',revision:'r1',confirm:true})).toMatchObject({automatic:false});
    expect(f.reviewer.review).toHaveBeenCalledOnce();
  });
  it('does not replay a failed automatic call, but permits explicit manual retry',async()=>{
    const f=setup();enable(f,true);
    f.reviewer.review.mockRejectedValueOnce(new Error('provider failed'));
    await expect(f.service.run('shop','d1',auto)).rejects.toThrow('provider failed');
    expect(await f.service.run('shop','d1',auto)).toBeNull();
    expect(f.reviewer.review).toHaveBeenCalledOnce();
    expect(await f.service.run('shop','d1',{key:'title',revision:'r1',confirm:true})).toMatchObject({automatic:false});
    expect(f.reviewer.review).toHaveBeenCalledTimes(2);
  });
});
