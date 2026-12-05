import { describe, expect, it } from 'vitest';
import { projectCopy } from '@shared/content/project-copy';
import { outcomes } from '@shared/content/outcomes';
describe('V6 content',()=>{
 it('eight projects have bilingual summary, problem and role',()=>{
  expect(Object.keys(projectCopy)).toHaveLength(8);
  for(const c of Object.values(projectCopy)) for(const s of Object.values(c)){expect(s.ko.length).toBeGreaterThan(0);expect(s.en.length).toBeGreaterThan(0);}
 });
 it('keeps measured outcomes separate from the partner baseline',()=>{
  expect(outcomes.find(x=>x.id==='revenue-analytics')?.value).toBe('95%');
  expect(outcomes.find(x=>x.id==='launch-calendar')?.value).toBe('96.7%');
  expect(outcomes.find(x=>x.id==='partner-outreach')?.value).toBe('60+');
  expect(outcomes.find(x=>x.id==='partner-outreach')?.before).toBeUndefined();
 });
});
