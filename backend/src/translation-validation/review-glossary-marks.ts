import { analyzeGlossaryText, glossaryAllowedTargets, glossaryRuleMode, glossaryVisibleText } from '../glossary/glossary-rule.utils.js';
import type { ResolvedGlossaryRule } from '../glossary/glossary.types.js';

// The validator's selected rules and actual matched forms, never a guess at alignment.
export function reviewGlossaryMarks(source:string, locale:string, rules:ResolvedGlossaryRule[]) {
  const {selected}=analyzeGlossaryText(rules,glossaryVisibleText(source),locale);
  const rows=new Map<string,{id:string;sourceTerm:string;sourceForms:string[];targetForms:string[];caseSensitive:boolean;ruleType:string;mode:string}>();
  for(const hit of selected) {
    const rule=hit.rule;
    const row=rows.get(rule.id)??{id:rule.id,sourceTerm:rule.sourceTerm,sourceForms:[],targetForms:[],
      caseSensitive:rule.caseSensitive,ruleType:rule.ruleType,mode:glossaryRuleMode(rule)};
    row.sourceForms=[...new Set([...row.sourceForms,hit.text])];
    row.targetForms=[...new Set([...row.targetForms,...glossaryAllowedTargets(rule,hit.text)])];
    rows.set(rule.id,row);
  }
  return [...rows.values()];
}
