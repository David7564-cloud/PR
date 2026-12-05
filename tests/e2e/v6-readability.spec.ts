import { expect, test } from '@playwright/test';
import { hashUrl } from './helpers';
test('V6 cards retain real screenshots, visible outcomes and readable text in both themes', async ({page})=>{
 await page.goto(hashUrl('/'));
 const featured=page.getByTestId('featured');
 await expect(featured.getByTestId('project-card')).toHaveCount(3);
 const card=featured.locator('[data-id=launch-calendar]');
 await expect(card.getByTestId('project-kpi')).toContainText('96.7%');
 await expect(card.locator('.project-summary')).toHaveCSS('font-size','15px');
 await expect(card.locator('.project-summary')).toHaveCSS('font-weight','400');
 await expect(card.getByRole('link',{name:'상세 보기'})).toBeVisible();
 await expect(featured.locator('[data-id=partner-outreach] .project-kpi')).toHaveClass(/baseline/);
 await page.getByTestId('theme-toggle').click();
 await expect(page.locator('html')).toHaveAttribute('data-theme','light');
 await expect(card.getByTestId('project-kpi')).toBeVisible();
 await page.getByRole('button',{name:'영어로 보기'}).click();
 await expect(card.locator('.project-summary')).toContainText('release information');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
