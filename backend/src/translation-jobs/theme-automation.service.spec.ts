import {describe,it,expect} from 'vitest';
import {validAutomationCandidate,themeBudget} from './theme-automation.service.js';
describe('Theme automation admission',()=>{
 const candidate={resourceGid:'gid://shopify/OnlineStoreThemeJsonTemplate/index?theme_id=123',key:'title',digest:'abc',characters:400};
 it('accepts only a verified theme identity and bounded text metadata',()=>{
   expect(validAutomationCandidate(candidate,'123')).toBe(true);
   expect(validAutomationCandidate(candidate,'321')).toBe(false);
   for(const characters of [0,2001,-1,1.2])expect(validAutomationCandidate({...candidate,characters},'123')).toBe(false);
 });
 it('shares character and item caps with standard automation',()=>{
   expect(themeBudget(1000,500,600,100,1,400)).toBe(true);
   expect(themeBudget(1000,500,601,100,1,400)).toBe(false);
   expect(themeBudget(1000,500,0,101,1,400)).toBe(false);
   expect(themeBudget(1000,500,0,0,10,1)).toBe(false);
 });
});
