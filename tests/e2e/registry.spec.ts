import { expect, test } from '@playwright/test';
import { hashUrl, readRegistry } from './helpers';

const STAT_KEYS = ['liveDemos', 'projects', 'categories', 'features', 'automations'] as const;

test('fixture 는 production 게이트를 따른다(gamma 제외)', () => {
  const ids = readRegistry().entries.filter((e) => e.id.startsWith('fixture-')).map((e) => e.id);
  expect(ids).toEqual(['fixture-alpha', 'fixture-beta']);
});

test('홈 수치는 manifest 자동 집계(E2E 레지스트리와 일치)', async ({ page }) => {
  const { stats } = readRegistry();
  await page.goto(hashUrl('/'));
  for (const k of STAT_KEYS) {
    await expect(page.getByTestId(`stat-${k}`).locator('b'), k).toHaveText(String(stats[k]));
  }
  await expect(page.locator('[data-testid=project-card][data-id=fixture-gamma]')).toHaveCount(0);
  await expect(page.locator('[data-testid=project-card][data-id=fixture-alpha]')).toHaveCount(1);
});

test('카테고리 필터와 검색', async ({ page }) => {
  const registry = readRegistry();
  await page.goto(hashUrl('/projects'));
  const cards = page.getByTestId('project-card');
  const fixtureCards = page.locator('[data-testid=project-card][data-id^=fixture-]');
  await expect(cards).toHaveCount(registry.entries.length);
  await expect(fixtureCards).toHaveCount(2);
  await page.getByRole('button', { name: '모니터링·인텔리전스' }).click();
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-beta');
  await page.getByRole('button', { name: '전체' }).click();
  await page.getByRole('searchbox').fill('Alpha');
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-alpha');
  await page.getByRole('searchbox').fill('zzz-none');
  await expect(page.getByTestId('empty-state')).toBeVisible();
});
