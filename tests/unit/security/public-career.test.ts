import { describe, expect, it } from 'vitest';
import { approvedCareerFields, careerFieldScopes } from '@security/scanner/public-career';
import { scanText } from '@security/scanner/scan';
import { parseDenylist } from '@security/scanner/denylist';
describe('reviewed career labels',()=>{
 it('redacts only the names while retaining the surrounding career description',()=>{
  const fields=approvedCareerFields('ko');
  expect(fields['title:game'].redacted).toContain('게임사업');
  expect(fields['title:game'].redacted).not.toContain('원스토어');
  expect(fields.summary.redacted).toContain('현업의 비효율');
  expect(fields.summary.redacted).not.toContain('원스토어');
  expect(approvedCareerFields('en')['title:ax'].redacted).not.toContain('ONE store');
 });
 it('has no exemption on project, demo or other routes',()=>{
  expect(Object.keys(careerFieldScopes).sort()).toEqual(['/','/about','/career']);
  expect(careerFieldScopes['/projects']).toBeUndefined();
  expect(careerFieldScopes['/demo/launch-calendar']).toBeUndefined();
 });
 it('removed related-project labels no longer have a scoped exception',()=>{
  for(const lang of ['ko','en'] as const) {
   expect(Object.keys(approvedCareerFields(lang)).some(k=>k.startsWith('related:'))).toBe(false);
  }
  expect(careerFieldScopes['/career'].some(s=>s.selector.includes('career-related'))).toBe(false);
 });
 it('preserves strict private-list checks on all unapproved text',()=>{
  const list=parseDenylist('원스토어\nexact:AX TF\nprivate-marker','fixture');
  expect(scanText('원스토어 private-marker','demo',list,[])).toHaveLength(2);
  expect(scanText(approvedCareerFields('ko')['title:ax'].redacted,'approved',list,[])).toHaveLength(0);
  expect(scanText(approvedCareerFields('ko')['title:ax'].value+' private-marker','unexpected',list,[])).toHaveLength(3);
 });
});
