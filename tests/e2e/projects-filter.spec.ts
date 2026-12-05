import { expect, test } from '@playwright/test';
import { hashUrl, trackErrors } from './helpers';

test('Projects: 상태·기술 필터', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(hashUrl('/projects'));
  const fixtureCards = page.locator('[data-testid=project-card][data-id^=fixture-]');
  await expect(fixtureCards).toHaveCount(2);
  const tech = page.getByLabel('기술', { exact: true });
  await page.getByTestId('project-type-live-demo').click();
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-alpha');
  await page.getByTestId('project-type-all').click();
  await tech.selectOption('TypeScript');
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-alpha');
  await tech.selectOption('');
  await expect(fixtureCards).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('Projects 제목 단계: h1 다음 h2, 카드 제목은 h3', async ({ page }) => {
  await page.goto(hashUrl('/projects'));
  const levels = await page.$$eval('main h1, main h2, main h3', (hs) => hs.map((h) => Number(h.tagName[1])));
  expect(levels[0]).toBe(1);
  expect(levels[1]).toBe(2);
  for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
});
