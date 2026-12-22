import { TranslationValidatorService } from './translation-validator.service.js';

describe('TranslationValidatorService', () => {
  let validator: TranslationValidatorService;

  beforeEach(() => {
    validator = new TranslationValidatorService();
  });

  const validate = (
    sourceValue: string,

    translatedValue: string,
  ) =>
    validator.validate({
      sourceValue,
      translatedValue,

      sourceLocale: 'en',

      targetLocale: 'it',

      contentType: 'SINGLE_LINE_TEXT_FIELD',

      resourceType: 'PRODUCT',

      fieldKey: 'title',
    });

  it('passes a normal translation', () => {
    const result = validate(
      'The Inventory Not Tracked Snowboard',
      'Lo snowboard non registrato in inventario',
    );

    expect(result.passed).toBe(true);

    expect(result.errorCount).toBe(0);
  });

  it('fails when a Liquid token disappears', () => {
    const result = validate('Hello {{ customer.first_name }}', 'Ciao cliente');

    expect(result.passed).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'LIQUID_TOKEN_MISMATCH',

          severity: 'ERROR',
        }),
      ]),
    );
  });

  it('fails when a placeholder changes', () => {
    const result = validate(
      'Hello {name}, you have %d items.',
      'Ciao {nome}, hai %d articoli.',
    );

    expect(result.passed).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'PLACEHOLDER_MISMATCH',

          severity: 'ERROR',
        }),
      ]),
    );
  });

  it('keeps Shopify interpolation syntax distinct from generic brace variables', () => {
    expect(validate('Arriva in %{count} spedizioni', 'Arrives in %{count} shipments').passed).toBe(true);
    for(const value of ['Arrives in {count} shipments','Arrives in %{number} shipments','Arrives in shipments']){
      expect(validate('Arriva in %{count} spedizioni',value).issues).toEqual(expect.arrayContaining([expect.objectContaining({code:'PLACEHOLDER_MISMATCH',severity:'ERROR'})]));
    }
  });

  it('fails when a URL changes', () => {
    const result = validate(
      'Visit https://example.com/products',
      'Visita https://example.it/products',
    );

    expect(result.passed).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'URL_MISMATCH',

          severity: 'ERROR',
        }),
      ]),
    );
  });

  it('fails when an email changes', () => {
    const result = validate(
      'Contact support@example.com',
      'Contatta assistenza@example.com',
    );

    expect(result.passed).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'EMAIL_MISMATCH',

          severity: 'ERROR',
        }),
      ]),
    );
  });

  it('fails when HTML structure changes', () => {
    const result = validate(
      '<p>Hello <strong>world</strong></p>',
      '<p>Ciao mondo</p>',
    );

    expect(result.passed).toBe(false);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'HTML_STRUCTURE_MISMATCH',

          severity: 'ERROR',
        }),
      ]),
    );
  });

  it('warns when numbers change without blocking validation', () => {
    const result = validate(
      'Save 20% on orders over 100 EUR',
      'Risparmia il 25% sugli ordini superiori a 100 EUR',
    );

    expect(result.passed).toBe(true);

    expect(result.warningCount).toBeGreaterThan(0);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'NUMBER_TOKEN_MISMATCH',

          severity: 'WARNING',
        }),
      ]),
    );
  });

  it('warns when translation equals source', () => {
    const result = validate('Snowboard', 'Snowboard');

    expect(result.passed).toBe(true);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'SAME_AS_SOURCE',

          severity: 'WARNING',
        }),
      ]),
    );
  });

  it('warns when translation is abnormally short', () => {
    const result = validate(
      'This is a considerably longer product description used for testing.',
      'Ciao',
    );

    expect(result.passed).toBe(true);

    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'LENGTH_RATIO_LOW',

          severity: 'WARNING',
        }),
      ]),
    );
  });

  it('fails when a protected glossary term is changed', () => {
    const result = validator.validate({
      sourceValue: 'Ceramics from Vietri',
      translatedValue: 'Ceramiche di Vetria',
      sourceLocale: 'en',
      targetLocale: 'it',
      glossaryRules: [
        {
          id: 'g1',
          glossaryId: 'glossary-1',
          glossaryName: 'Master Glossary',
          sourceTerm: 'Vietri',
          targetLocale: '*',
          targetTerm: null,
          ruleType: 'DO_NOT_TRANSLATE',
          caseSensitive: true,
          notes: null,
        },
      ],
    });

    expect(result.passed).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GLOSSARY_PROTECTED_TERM_CHANGED',
          severity: 'ERROR',
        }),
      ]),
    );
  });

  it('fails when a preferred glossary translation is missing', () => {
    const result = validator.validate({
      sourceValue: 'Handmade ceramic bowl',
      translatedValue: 'Ciotola di ceramica artigianale',
      sourceLocale: 'en',
      targetLocale: 'it',
      glossaryRules: [
        {
          id: 'g2',
          glossaryId: 'glossary-1',
          glossaryName: 'Master Glossary',
          sourceTerm: 'Handmade',
          targetLocale: 'it',
          targetTerm: 'Fatto a mano',
          ruleType: 'PREFERRED_TRANSLATION',
          caseSensitive: false,
          notes: null,
        },
      ],
    });

    expect(result.passed).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GLOSSARY_REQUIRED_TERM_MISSING',
          severity: 'ERROR',
        }),
      ]),
    );
  });

  it('fails when a forbidden glossary translation is used', () => {
    const result = validator.validate({
      sourceValue: 'Handmade ceramic bowl',
      translatedValue: 'Ciotola di ceramica artigianale',
      sourceLocale: 'en',
      targetLocale: 'it',
      glossaryRules: [
        {
          id: 'g3',
          glossaryId: 'glossary-1',
          glossaryName: 'Master Glossary',
          sourceTerm: 'Handmade',
          targetLocale: 'it',
          targetTerm: 'artigianale',
          ruleType: 'FORBIDDEN_TRANSLATION',
          caseSensitive: false,
          notes: null,
        },
      ],
    });

    expect(result.passed).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'GLOSSARY_FORBIDDEN_TERM_USED',
          severity: 'ERROR',
        }),
      ]),
    );
  });

  it('passes when all glossary requirements are satisfied', () => {
    const result = validator.validate({
      sourceValue: 'ACA Handmade ceramic from Vietri',
      translatedValue: 'Ceramica ACA fatta a mano di Vietri',
      sourceLocale: 'en',
      targetLocale: 'it',
      glossaryRules: [
        {
          id: 'g4',
          glossaryId: 'glossary-1',
          glossaryName: 'Master Glossary',
          sourceTerm: 'ACA',
          targetLocale: '*',
          targetTerm: null,
          ruleType: 'DO_NOT_TRANSLATE',
          caseSensitive: true,
          notes: null,
        },
        {
          id: 'g5',
          glossaryId: 'glossary-1',
          glossaryName: 'Master Glossary',
          sourceTerm: 'Handmade',
          targetLocale: 'it',
          targetTerm: 'fatta a mano',
          ruleType: 'PREFERRED_TRANSLATION',
          caseSensitive: false,
          notes: null,
        },
        {
          id: 'g6',
          glossaryId: 'glossary-1',
          glossaryName: 'Master Glossary',
          sourceTerm: 'Handmade',
          targetLocale: 'it',
          targetTerm: 'artigianale',
          ruleType: 'FORBIDDEN_TRANSLATION',
          caseSensitive: false,
          notes: null,
        },
      ],
    });

    expect(result.passed).toBe(true);
    expect(result.version).toBe('deterministic-v7-guided-review');
  });

});


describe('HTML safety at deterministic validation boundary', () => {
  const validator = new TranslationValidatorService();
  const check = (sourceValue: string, translatedValue: string) => validator.validate({
    sourceValue, translatedValue, sourceLocale: 'it', targetLocale: 'en', contentType: 'HTML', resourceType: 'PRODUCT', fieldKey: 'body_html',
  });
  it('accepts clean formatted HTML and ordinary escaped comparisons', () => {
    expect(check('<p>Questo piatto e fatto a mano.</p>', '<p>This plate is handmade.</p>').passed).toBe(true);
    expect(check('<p>2 &lt; 3 e vero</p>', '<p>2 &lt; 3 is true</p>').passed).toBe(true);
  });
  it('blocks encoded HTML from Shopify before review', () => {
    const outcome = check('<p>&lt;p&gt;Descrizione&lt;/p&gt;</p>', '<p>&lt;p&gt;Description&lt;/p&gt;</p>');
    expect(outcome.passed).toBe(false);
    expect(outcome.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'HTML_ESCAPED_MARKUP', severity: 'ERROR' })]));
  });
  it('blocks multiple levels of HTML escaping', () => {
    const outcome = check('<p>&amp;lt;p&amp;gt;Descrizione&amp;lt;/p&amp;gt;</p>', '<p>&amp;lt;p&amp;gt;Description&amp;lt;/p&amp;gt;</p>');
    expect(outcome.passed).toBe(false);
    expect(outcome.issues.some(issue => issue.code === 'HTML_ESCAPED_MARKUP')).toBe(true);
  });
  it('blocks a code-only source, preserving normal inline code', () => {
    expect(check('<p><code>Testo italiano</code></p>', '<p><code>English text</code></p>').passed).toBe(false);
    expect(check('<p>Scrivi <code>npm test</code> ora.</p>', '<p>Run <code>npm test</code> now.</p>').passed).toBe(true);
  });
  it('blocks malformed nested tags and unsafe active content', () => {
    expect(check('<p><strong>Testo</p></strong>', '<p><strong>Text</p></strong>').passed).toBe(false);
    expect(check('<p>Testo</p>', '<p><script>alert(1)</script>Text</p>').passed).toBe(false);
  });
});

describe('12E glossary occurrence validation', () => {
  const validator = new TranslationValidatorService();
  const base = { glossaryId:'g',glossaryName:'Master',targetLocale:'en',ruleType:'PREFERRED_TRANSLATION' as const,caseSensitive:false,notes:null };
  const rules = ['Vietri','Vietri sul Mare','Vietri sul Mare, Italia'].map((sourceTerm,i)=>({...base,id:String(i),sourceTerm,targetTerm:'Vietri sul Mare, Italy'}));
  it('counts multiple independent occurrences instead of accepting a single target',()=>{
    const result=validator.validate({sourceLocale:'it',targetLocale:'en',sourceValue:'Vietri e Vietri sul Mare',translatedValue:'Vietri sul Mare, Italy',glossaryRules:rules});
    expect(result.issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_REQUIRED_TERM_MISSING',severity:'ERROR'}));
  });
  it('rejects a conflicting mandatory target',()=>{
    const result=validator.validate({sourceLocale:'it',targetLocale:'en',sourceValue:'Vietri',translatedValue:'Vietri sul Mare, Italy',glossaryRules:[rules[0],{...rules[0],id:'conflict',targetTerm:'Vietri coast'}]});
    expect(result.issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_RULE_CONFLICT',severity:'ERROR'}));
  });
  it('fails leaked or duplicated provider tokens',()=>{
    const result=validator.validate({sourceLocale:'it',targetLocale:'en',sourceValue:'Vietri',translatedValue:'Vietri sul Mare, Italy __ACA_GLOSSARY_0__',glossaryRules:rules});
    expect(result.issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_TOKEN_UNRESOLVED',severity:'ERROR'}));
  });
});


describe('12G contextual terminology', () => {
  const validator = new TranslationValidatorService();
  const base = {id:'paint',glossaryId:'g',glossaryName:'Master',sourceTerm:'dipinto a mano',targetLocale:'en',targetTerm:'hand-painted',ruleType:'PREFERRED_TRANSLATION' as const,caseSensitive:false,notes:null};
  const profile = {category:'COMPOUND_ADJECTIVE' as const,mode:'VARIANTS' as const,feature:'HYPHENATED_COMPOUND' as const,sourceVariants:['dipinta a mano','dipinte a mano'],targetVariants:['painted by hand']};
  const validate = (sourceValue:string, translatedValue:string, mode:'VARIANTS'|'CONTEXTUAL'='VARIANTS') => validator.validate({sourceValue,translatedValue,sourceLocale:'it',targetLocale:'en',glossaryRules:[{...base,linguisticProfile:{...profile,mode}}]});
  it('counts explicit source aliases and both allowed target forms without double counting',()=>{
    expect(validate('Ceramica dipinta a mano e piatto dipinto a mano','Hand-painted ceramic and a plate painted by hand').issues.some(i=>i.code==='GLOSSARY_REQUIRED_TERM_MISSING')).toBe(false);
    expect(validate('Ceramica dipinta a mano e piatto dipinto a mano','Hand-painted ceramic and plate').issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_REQUIRED_TERM_MISSING',severity:'ERROR'}));
  });
  it('holds contextual translations in review even when the allowed term is present',()=>{
    expect(validate('Ceramica dipinta a mano','Hand-painted ceramic','CONTEXTUAL').issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_CONTEXT_REVIEW_REQUIRED',severity:'WARNING'}));
    expect(validate('Ceramica dipinta a mano','Ceramic made by artisans','CONTEXTUAL').issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_REQUIRED_TERM_MISSING',severity:'ERROR'}));
  });
});

describe('12Q visible terminology and review diagnostics',()=>{
  const validator=new TranslationValidatorService();
  const base={glossaryId:'g',glossaryName:'Master',targetLocale:'en',ruleType:'PREFERRED_TRANSLATION' as const,caseSensitive:false,notes:null};
  const vietri={...base,id:'vietri',sourceTerm:'Vietri',targetTerm:'Vietri sul Mare, Italy'};
  const protectedPlace={...base,id:'full',sourceTerm:'Vietri sul Mare',targetLocale:'*',targetTerm:null,ruleType:'DO_NOT_TRANSLATE' as const};
  const workshop={...base,id:'workshop',sourceTerm:'botteghe',targetTerm:'workshop'};
  const check=(sourceValue:string,translatedValue:string,extra:any[]=[])=>validator.validate({sourceValue,translatedValue,sourceLocale:'it',targetLocale:'en',contentType:'HTML',glossaryRules:[vietri,protectedPlace,workshop,...extra]});
  it('counts exact visible phrases through formatting and encoded spaces',()=>{
    const r=check('<p>Vietri e <strong>Vietri</strong> e Vietri.</p>',
      '<p><strong>Vietri sul Mare</strong>, Italy and Vietri&nbsp;sul Mare, Italy and Vietri&#160;sul Mare, Italy.</p>');
    expect(r.issues.filter(i=>i.code.startsWith('GLOSSARY_'))).toEqual([]);
  });
  it('honors the longer protected source phrase across inline tags',()=>{
    const r=check('<p>Vietri <strong>sul Mare</strong> e Vietri.</p>',
      '<p>Vietri <strong>sul Mare</strong> and Vietri sul Mare, Italy.</p>');
    expect(r.issues.filter(i=>i.code.startsWith('GLOSSARY_'))).toEqual([]);
  });
  it('reports the actual number found and exact matched text when only some occurrences exist',()=>{
    const r=check('<p>Vietri e Vietri e Vietri; botteghe e botteghe.</p>',
      '<p>Vietri sul Mare, Italy and Vietri&nbsp;sul Mare, Italy; workshop and workshops.</p>');
    expect(r.issues).toContainEqual(expect.objectContaining({sourceTerm:'Vietri',expectedCount:3,actualCount:2,missingCount:1,actual:['Vietri sul Mare, Italy','Vietri\u00a0sul Mare, Italy']}));
    expect(r.issues).toContainEqual(expect.objectContaining({sourceTerm:'botteghe',expectedCount:2,actualCount:1,missingCount:1,actual:['workshop']}));
    expect(r.passed).toBe(false);
  });
  it('accepts explicit plural variants but never silently expands exact rules',()=>{
    const flexible={...workshop,linguisticProfile:{category:'TERM',mode:'VARIANTS',feature:'INFLECTION',sourceVariants:[],targetVariants:['workshops']}};
    const r=validator.validate({sourceValue:'botteghe e botteghe',translatedValue:'workshops and workshop',sourceLocale:'it',targetLocale:'en',glossaryRules:[flexible as any]});
    expect(r.issues.some(i=>i.code==='GLOSSARY_REQUIRED_TERM_MISSING')).toBe(false);
  });
  it('does not count attributes, code, or phrases spanning block boundaries',()=>{
    for(const translated of ['<p title="Vietri sul Mare, Italy">City</p>','<p>Vietri</p><p>sul Mare, Italy</p>','<p>City <code>Vietri sul Mare, Italy</code></p>']){
      const r=check('<p>Vietri</p>',translated);
      expect(r.issues).toContainEqual(expect.objectContaining({code:'GLOSSARY_REQUIRED_TERM_MISSING',actualCount:0}));
    }
  });
  it('ignores numeric entity code points but detects real numeric changes',()=>{
    expect(check('<p>L&#39;arte del 2024</p>',"<p>Art from 2024</p>").issues.some(i=>i.code==='NUMBER_TOKEN_MISMATCH')).toBe(false);
    expect(check('<p>Arte del &#50;024</p>',"<p>Art from 2024</p>").issues.some(i=>i.code==='NUMBER_TOKEN_MISMATCH')).toBe(false);
    expect(check('<p>Arte del 2024</p>',"<p>Art from 2025</p>").issues).toContainEqual(expect.objectContaining({code:'NUMBER_TOKEN_MISMATCH',expected:['2024'],actual:['2025']}));
    expect(check('<p>Arte del 2024</p>',"<p>Art from 2024 and 2025</p>").issues).toContainEqual(expect.objectContaining({code:'NUMBER_TOKEN_MISMATCH',expected:['2024'],actual:['2024','2025']}));
  });
});
