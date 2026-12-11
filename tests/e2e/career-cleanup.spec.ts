import { expect,test } from '@playwright/test';
import { hashUrl,trackErrors } from './helpers';

test('Career retains five sections without the related project gallery in both languages',async({page})=>{
 const errors=trackErrors(page);
 await page.goto(hashUrl('/career'));
 const main=page.locator('main');
 const headings=['Career Summary','Career Timeline','AX Transformation Experience','Business Experience','Cross-functional Collaboration'];
 for(const lang of ['ko','en']){
  if(lang==='en') await page.getByRole('button',{name:'영어로 보기'}).click();
  await expect(page.locator('html')).toHaveAttribute('lang',lang);
  await expect(main.getByRole('heading',{level:2})).toHaveText(headings);
  await expect(main.locator('.page-head > p')).toHaveText(lang==='ko'?'실제 고객 정보와 내부 자료는 공개하지 않습니다.':'Customer information and internal records are not disclosed.');
  await expect(main.getByText(/근무 기업명은 공개 요청에 따라 표기|경력은 본인 제공 정보입니다|Self-reported career history|Employer names are included at the owner/)).toHaveCount(0);
  await expect(main.locator('[aria-labelledby="career-related"]')).toHaveCount(0);
  await expect(main.locator('[data-public-career-field^="related:"]')).toHaveCount(0);
  await expect(main.getByText(/공개 프로젝트는 실제 업무 도구를 합성 데이터로 독립 재구현|Public projects are independent rebuilds of real work tools/)).toHaveCount(0);
  await expect(page.getByTestId('career-timeline').getByRole('listitem')).toHaveCount(5);
  await expect(main.getByRole('link',{name:lang==='ko'?/업무 철학 및 관심 직무 보기/:/See work philosophy and career interests/})).toBeVisible();
 }
 expect(errors).toEqual([]);
});
