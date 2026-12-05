import { expect,test } from '@playwright/test';
import { hashUrl } from './helpers';

test('PDF download links are visible on every main page and follow the language',async({page})=>{
 await page.goto(hashUrl('/'));
 const top=page.getByTestId('portfolio-pdf-header');
 const home=page.getByTestId('portfolio-pdf-home');
 await expect(top).toBeVisible();
 await expect(home).toBeVisible();
 await expect(top).toHaveAttribute('href','./portfolio-ko.pdf');
 await expect(home).toHaveAttribute('download','David-Portfolio-KO.pdf');
 await page.getByRole('button',{name:'영어로 보기'}).click();
 await expect(top).toHaveAttribute('href','./portfolio-en.pdf');
 await expect(home).toHaveAttribute('download','David-Portfolio-EN.pdf');
 await page.goto(hashUrl('/projects'));
 await expect(top).toHaveAttribute('href','./portfolio-en.pdf');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
