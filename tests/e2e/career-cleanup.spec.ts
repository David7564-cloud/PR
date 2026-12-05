import { expect,test } from '@playwright/test';
import { hashUrl,trackErrors } from './helpers';

test('Career retains five sections without the related project gallery in both languages',async({page})=>{
 const errors=trackErrors(page);
 await page.goto(hashUrl('/career'));
 const main=page.locator('main');
 const headings=['Career Summary','Career Timeline','Business Experience','AX Transformation Experience','Cross-functional Collaboration'];
 for(const lang of ['ko','en']){
  if(lang==='en') await page.getByRole('button',{name:'영어로 보기'}).click();
  await expect(page.locator('html')).toHaveAttribute('lang',lang);
  await expect(main.getByRole('heading',{level:2})).toHaveText(headings);
  await expect(main.locator('[aria-labelledby="career-related"]')).toHaveCount(0);
  await expect(main.locator('[data-public-career-field^="related:"]')).toHaveCount(0);
  await expect(main.getByText(/공개 프로젝트는 실제 업무 도구를 합성 데이터로 독립 재구현|Public projects are independent rebuilds of real work tools/)).toHaveCount(0);
  await expect(page.getByTestId('career-timeline').getByRole('listitem')).toHaveCount(5);
  await expect(main.getByRole('link',{name:lang==='ko'?/업무 철학 및 관심 직무 보기/:/See work philosophy and career interests/})).toBeVisible();
 }
 expect(errors).toEqual([]);
});
