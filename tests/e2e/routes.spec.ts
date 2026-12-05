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

test('상세 페이지: 목차 수 = 섹션 수, 정리 중 문구 없음', async ({ page }) => {
  await page.goto(hashUrl('/projects/fixture-alpha'));
  const n = await page.locator('.detail-section').count();
  expect(n).toBeGreaterThanOrEqual(9);
  await expect(page.getByRole('navigation', { name: '목차' }).locator('button.toc-link')).toHaveCount(n);
  await expect(page.locator('.detail-section', { hasText: '정리 중입니다.' })).toHaveCount(0);
});
