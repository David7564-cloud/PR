import { readFileSync } from 'node:fs';
import { expect,test } from '@playwright/test';
import { hashUrl,readRegistry,trackErrors } from './helpers';

test('unified project gallery counts, type deep links, search and language persist',async({page})=>{
 const entries=readRegistry().entries;
 const { featured } = JSON.parse(readFileSync('shared/content/profile.json', 'utf8')) as { featured: string[] };
 const errors=trackErrors(page);
 await page.goto(hashUrl('/projects'));
 const cards=page.getByTestId('project-card');
 const all=page.getByTestId('project-type-all');
 const demos=page.getByTestId('project-type-live-demo');
 const cases=page.getByTestId('project-type-case-study');
 await expect(cards).toHaveCount(entries.length);
 await expect(all.locator('strong')).toHaveText(String(entries.length));
 await demos.click();
 await expect(page).toHaveURL(/#\/projects\?type=live-demo$/);
 await expect(cards).toHaveCount(entries.filter(e=>e.type==='live-demo').length);
 await cases.click();
 await expect(cards).toHaveCount(featured.length);
 await page.reload();
 await expect(cases).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'영어로 보기'}).click();
 await expect(cases).toHaveAttribute('aria-pressed','true');
 await expect(all).toContainText('All projects');
 await page.getByRole('searchbox').fill('zzz-none');
 await expect(cards).toHaveCount(0);
 await page.getByRole('searchbox').fill('');
 await all.click();
 await expect(cards).toHaveCount(entries.length);
 await expect(all).toHaveAttribute('aria-pressed','true');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
 expect(errors).toEqual([]);
});

for(const [old,type] of [['/case-studies','case-study'],['/projects/demos','live-demo'],['/demo','live-demo']] as const){
 test('legacy gallery '+old+' redirects and preserves back navigation',async({page})=>{
  await page.goto(hashUrl('/about'));
  await expect(page.locator('h1')).toHaveText('About & Contact');
  await page.evaluate(path=>{location.hash=path},'#'+old);
  await expect(page).toHaveURL(new RegExp('#/projects\\?type='+type+'$'));
  await expect(page.getByTestId('project-type-'+type)).toHaveAttribute('aria-pressed','true');
  await page.goBack();
  await expect(page.locator('h1')).toHaveText('About & Contact');
 });
}
