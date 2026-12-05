import { expect, test } from '@playwright/test';
import { hashUrl, trackErrors } from './helpers';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('Impact: 섹션·미제공 표시·가로 넘침 없음', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(hashUrl('/impact'));
  for (const name of ['요약', '도입 전후 비교', '프로젝트별 지표', '근거 분류', 'ROI Simulator', '측정 방법', '운영 효과', '한계']) {
    await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('table', { name: '프로젝트별 지표 전체' })).toContainText('미제공');
  await expect(page.getByRole('table', { name: '프로젝트별 지표 전체' })).toContainText('도입 전 스프레드시트 수작업 집계 시간');
  await expect(page.getByText('본인 제공 · 측정 방법 미제공', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('ROI: CSV 내려받기와 결과 복사', async ({ page, browserName }) => {
  await page.goto(hashUrl('/impact'));
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV 내려받기' }).click()]);
  expect(download.suggestedFilename()).toBe('roi-simulation.csv');
  test.skip(browserName !== 'chromium', '클립보드 권한은 chromium 에서만 확인');
  await page.getByRole('button', { name: '결과 복사' }).click();
  await expect(page.getByText('결과를 복사했습니다.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('실제 비용 절감이나 성과를 보장하지 않습니다');
});
