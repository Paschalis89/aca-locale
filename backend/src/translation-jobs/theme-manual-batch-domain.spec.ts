import { batchPlanMatches, safeBatchPlan, usableQuota, batchDraftStatus } from './theme-manual-batch-domain.js';
describe('manual theme batch safety domain',()=>{
  it('pins identity and skips all paid or uncertain fields',()=>{
    const fields=[{key:'p',digest:'p',itemStatus:'PUBLISHED'},{key:'r',digest:'r',itemStatus:'VALIDATION_FAILED'},
      {key:'u',digest:'u',itemStatus:'FAILED',manualBatchUncertain:true},{key:'a',digest:'a'}];
    const plan=safeBatchPlan(fields);
    expect(plan).toEqual([{key:'a',digest:'a'}]);
    expect(batchPlanMatches([{key:'a',digest:'wrong'}],plan)).toBe(false);
    expect(safeBatchPlan([...fields,fields[0]])).toEqual([]);
    expect(batchDraftStatus(fields)).toBe('PARTIAL_REVIEW');
  });
  it('does not trust lagging quota reports after local consumption',()=>{
    expect(usableQuota(10,100,95,6)).toBe(false);
    expect(usableQuota(97,100,90,4)).toBe(false);
    expect(usableQuota(10,100,95,5)).toBe(true);
  });
});
