import { expect, test } from '@playwright/test';
import { hashUrl, ROUTES, trackErrors } from './helpers';

for (const route of ROUTES) {
  test(`접속: ${route}`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(hashUrl(route));
    await expect(page.locator('h1').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('없는 경로는 404 화면', async ({ page }) => {
  await page.goto(hashUrl('/no-such-page'));
  await expect(page.getByText('페이지를 찾을 수 없습니다')).toBeVisible();
});

test('로더 없는 데모는 준비 중', async ({ page }) => {
  await page.goto(hashUrl('/demo/fixture-alpha'));
  await expect(page.getByText('이 데모는 준비 중입니다.')).toBeVisible();
});

test('게이트 미완 프로젝트는 상세도 404', async ({ page }) => {
  await page.goto(hashUrl('/projects/fixture-gamma'));
  await expect(page.getByText('페이지를 찾을 수 없습니다')).toBeVisible();
});

test('상세 페이지 15개 섹션', async ({ page }) => {
  await page.goto(hashUrl('/projects/fixture-alpha'));
  await expect(page.locator('.detail-section')).toHaveCount(15);
});
