import { DeepLTranslationAdapter } from './deepl-translation.adapter.js';

import type { ResolvedGlossaryRule } from '../glossary/glossary.types.js';

const baseRule = (
  overrides: Partial<ResolvedGlossaryRule>,
): ResolvedGlossaryRule => ({
  id: 'rule-1',
  glossaryId: 'glossary-1',
  glossaryName: 'Master Glossary',
  sourceTerm: 'Vietri',
  targetLocale: '*',
  targetTerm: null,
  ruleType: 'DO_NOT_TRANSLATE',
  caseSensitive: false,
  notes: null,
  ...overrides,
});

describe('DeepLTranslationAdapter glossary integration', () => {
  it('protects required glossary terms before DeepL and restores them afterwards', async () => {
    const deepL = {
      translate: vi.fn().mockImplementation(async (input: { text: string }) => ({
        text: input.text,
        billedCharacters: 20,
      })),
    } as any;

    const adapter = new DeepLTranslationAdapter(deepL);

    const result = await adapter.translate({
      text: 'Handmade ceramic from Vietri',
      sourceLocale: 'en',
      targetLocale: 'it',
      glossaryRules: [
        baseRule({
          sourceTerm: 'Handmade',
          targetLocale: 'it',
          targetTerm: 'Fatto a mano',
          ruleType: 'PREFERRED_TRANSLATION',
        }),
        baseRule({
          sourceTerm: 'Vietri',
          ruleType: 'DO_NOT_TRANSLATE',
        }),
      ],
    });

    const sentText = deepL.translate.mock.calls[0][0].text as string;

    expect(sentText).toContain('__ACA_GLOSSARY_');
    expect(sentText).not.toContain('Handmade');
    expect(sentText).not.toContain('Vietri');
    expect(result.text).toContain('Fatto a mano');
    expect(result.text).toContain('Vietri');
  });
});

describe('DeepLTranslationAdapter HTML safety', () => {
  it('sends valid HTML unchanged and preserves translated markup', async () => {
    const deepL = {
      translate: vi.fn().mockResolvedValue({
        text: '<p>This ceramic plate is handmade on the Amalfi Coast.</p>',
        billedCharacters: 75,
      }),
    } as any;
    const adapter = new DeepLTranslationAdapter(deepL);
    const result = await adapter.translate({
      text: '<p>Questo piatto in ceramica è realizzato a mano sulla Costiera Amalfitana.</p>',
      contentType: 'HTML',
      sourceLocale: 'it',
      targetLocale: 'en',
    });
    expect(deepL.translate).toHaveBeenCalledWith(expect.objectContaining({
      contentType: 'HTML',
      text: '<p>Questo piatto in ceramica è realizzato a mano sulla Costiera Amalfitana.</p>',
    }));
    expect(result.text).toBe('<p>This ceramic plate is handmade on the Amalfi Coast.</p>');
  });

  it('does not call DeepL for escaped HTML or code-only prose', async () => {
    const deepL = { translate: vi.fn() } as any;
    const adapter = new DeepLTranslationAdapter(deepL);
    for (const text of [
      '<p>&lt;p&gt;Descrizione&lt;/p&gt;</p>',
      '<p><code>Descrizione del prodotto</code></p>',
    ]) {
      await expect(adapter.translate({ text, contentType: 'HTML', sourceLocale: 'it', targetLocale: 'en' })).rejects.toThrow();
    }
    expect(deepL.translate).not.toHaveBeenCalled();
  });

  it('rejects a DeepL response that leaves substantial Italian HTML prose unchanged', async () => {
    const text = '<p>Questo piatto in ceramica è realizzato a mano da artigiani della Costiera Amalfitana.</p>';
    const deepL = { translate: vi.fn().mockResolvedValue({ text }) } as any;
    const adapter = new DeepLTranslationAdapter(deepL);
    await expect(adapter.translate({ text, contentType: 'HTML', sourceLocale: 'it', targetLocale: 'en' })).rejects.toThrow(/identical to the source/);
  });
});

describe('12G contextual source remains visible to DeepL', () => {
  it('only protects exact rules and leaves the adjective visible for natural translation', async () => {
    const deepL = {translate:vi.fn().mockImplementation(async (input:{text:string})=>({text:input.text.replace('dipinta a mano','painted by hand'),billedCharacters:40}))} as any;
    const adapter=new DeepLTranslationAdapter(deepL);
    const result=await adapter.translate({text:'Vietri: ceramica dipinta a mano',sourceLocale:'it',targetLocale:'en',glossaryRules:[
      baseRule({id:'town'}),
      baseRule({id:'paint',sourceTerm:'dipinto a mano',targetTerm:'hand-painted',targetLocale:'en',ruleType:'PREFERRED_TRANSLATION',linguisticProfile:{category:'COMPOUND_ADJECTIVE',mode:'CONTEXTUAL',feature:'HYPHENATED_COMPOUND',sourceVariants:['dipinta a mano'],targetVariants:['painted by hand']}})
    ]});
    expect(deepL.translate.mock.calls[0][0].text).toContain('dipinta a mano');
    expect(deepL.translate.mock.calls[0][0].text).not.toContain('Vietri');
    expect(result.text).toContain('Vietri');
    expect(result.text).toContain('painted by hand');
  });
});

describe('13C.1 DeepL quota',()=>{
  it('preserves a typed quota-exhausted error for the fallback policy',async()=>{
    const {DeepLTranslationService,DeepLQuotaExceededError}=await import('./deepl-translation.service.js');
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{"message":"Quota exceeded"}',{status:456})));
    try {
      const service=new DeepLTranslationService({getDeepLConfiguration:()=>({apiKey:'mock',apiUrl:'https://mock.invalid'})} as any);
      await expect(service.translate({text:'Ceramica',sourceLocale:'it',targetLocale:'en'})).rejects.toBeInstanceOf(DeepLQuotaExceededError);
    } finally {vi.unstubAllGlobals();}
  });
});
