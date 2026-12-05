import { expect, test } from '@playwright/test';
import { hashUrl, trackErrors } from './helpers';

test('Projects: 상태·기술 필터', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(hashUrl('/projects'));
  const fixtureCards = page.locator('[data-testid=project-card][data-id^=fixture-]');
  await expect(fixtureCards).toHaveCount(2);
  const tech = page.getByLabel('기술', { exact: true });
  await page.getByTestId('project-type-case-study').click();
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-beta');
  await page.getByTestId('project-type-all').click();
  await tech.selectOption('TypeScript');
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-alpha');
  await tech.selectOption('');
  await expect(fixtureCards).toHaveCount(2);
  expect(errors).toEqual([]);
});
