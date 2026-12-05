import { expect, test } from '@playwright/test';
import { hashUrl, trackErrors } from './helpers';

test('Projects: 상태·기술 필터', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(hashUrl('/projects'));
  const fixtureCards = page.locator('[data-testid=project-card][data-id^=fixture-]');
  await expect(fixtureCards).toHaveCount(2);
  const status = page.getByLabel('유형', { exact: true });
  const tech = page.getByLabel('기술', { exact: true });
  await status.selectOption('case-study');
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-beta');
  await status.selectOption('all');
  await tech.selectOption('TypeScript');
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-alpha');
  await tech.selectOption('');
  await expect(fixtureCards).toHaveCount(2);
  expect(errors).toEqual([]);
});
