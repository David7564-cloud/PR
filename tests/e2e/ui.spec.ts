import { expect, test } from '@playwright/test';
import { hashUrl, ROUTES } from './helpers';

test('저장된 테마가 없으면 OS 설정과 무관하게 다크로 시작하고 아무것도 저장하지 않는다', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(hashUrl('/'));
  const html = page.locator('html');
  const toggle = page.getByTestId('theme-toggle');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(10, 10, 11)');
  expect(await page.evaluate(() => localStorage.getItem('dp:theme'))).toBeNull();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('테마 전환과 유지', async ({ page }) => {
  await page.goto(hashUrl('/'));
  const html = page.locator('html');
  const toggle = page.getByTestId('theme-toggle');
  // 첫 방문은 다크(기본값). 전환하면 라이트, 다시 전환하면 다크가 되고 저장된다.
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await toggle.click();
  const first = await html.getAttribute('data-theme');
  expect(first).toBe('light');
  await toggle.click();
  const second: string = 'dark';
  await expect(html).toHaveAttribute('data-theme', second);
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', second);
  await expect(toggle).toHaveAttribute('aria-pressed', String(second === 'light'));
});

test('언어 전환', async ({ page }) => {
  await page.goto(hashUrl('/about'));
  await expect(page.locator('h1')).toHaveText('About & Contact');
  await page.getByRole('button', { name: '영어로 보기' }).click();
  await expect(page.getByText('How I work')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('언어 설정은 새로고침 뒤에도 유지된다', async ({ page }) => {
  await page.goto(hashUrl('/about'));
  await page.getByRole('button', { name: '영어로 보기' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('How I work')).toBeVisible();
});

test('ROI 입력이 결과를 바꾼다', async ({ page }) => {
  await page.goto(hashUrl('/impact'));
  await expect(page.getByTestId('roi-base-savedHours')).toContainText('181.5');
  await page.getByLabel('자동화 전 처리 시간 (분/건)').fill('120');
  await expect(page.getByTestId('roi-base-savedHours')).toContainText('379.5');
});

test('모바일 메뉴', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  await page.goto(hashUrl('/'));
  const nav = page.locator('#primary-nav');
  await expect(nav).toBeHidden();
  await page.getByRole('button', { name: '메뉴' }).click();
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link')).toHaveCount(6);
  await expect(nav.getByRole('link', { name: 'Case Studies', exact: true })).toHaveCount(0);
  await nav.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('Projects');
});

test('가로 스크롤 없음 (모든 라우트)', async ({ page }) => {
  for (const r of ROUTES) {
    await page.goto(hashUrl(r));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, r).toBeLessThanOrEqual(0);
  }
});
