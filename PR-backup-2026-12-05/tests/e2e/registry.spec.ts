import { expect, test } from '@playwright/test';
import { hashUrl, readRegistry } from './helpers';

test('fixture 는 production 게이트를 따른다(gamma 제외)', () => {
  const ids = readRegistry().entries.filter((e) => e.id.startsWith('fixture-')).map((e) => e.id);
  expect(ids).toEqual(['fixture-alpha', 'fixture-beta']);
});

test('홈 대표 프로젝트는 profile.featured 3개', async ({ page }) => {
  await page.goto(hashUrl('/'));
  const cards = page.locator('[data-testid=featured] [data-testid=project-card]');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toHaveAttribute('data-id', 'agent-office');
  await expect(page.locator('[data-testid=project-card][data-id=fixture-gamma]')).toHaveCount(0);
});

test('카테고리 필터와 검색', async ({ page }) => {
  const registry = readRegistry();
  await page.goto(hashUrl('/projects'));
  const cards = page.getByTestId('project-card');
  const fixtureCards = page.locator('[data-testid=project-card][data-id^=fixture-]');
  await expect(cards).toHaveCount(registry.entries.length);
  await expect(fixtureCards).toHaveCount(2);
  await page.getByRole('button', { name: '자동화' }).click();
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-beta');
  await page.getByRole('button', { name: '전체' }).click();
  await page.getByRole('searchbox').fill('Alpha');
  await expect(fixtureCards).toHaveCount(1);
  await expect(fixtureCards.first()).toHaveAttribute('data-id', 'fixture-alpha');
  await page.getByRole('searchbox').fill('zzz-none');
  await expect(page.getByTestId('empty-state')).toBeVisible();
});
