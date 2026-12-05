import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { hashUrl, readRegistry, trackErrors } from './helpers';

// STAR 사례는 이 세 건. 설계 사례 두 건은 라벨만 바뀐다.
const STAR = ['agent-office', 'partner-outreach', 'revenue-analytics'];
const DESIGN = ['design-review-skill', 'candidate-grading-design'];

test('STAR 사례 칩: 사례가 있는 카드 3개, 배지와 사례 보기 링크', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(hashUrl('/case-studies'));
  await expect(page).toHaveURL(/#\/projects\?type=case-study$/);
  const chip = page.getByTestId('project-type-case-study');
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(chip).toContainText('STAR 사례');
  await expect(chip.locator('strong')).toHaveText('3');
  for (const id of STAR) {
    const card = page.locator(`[data-testid=project-card][data-id=${id}]`);
    await expect(card, id).toHaveCount(1);
    await expect(card.getByTestId('star-badge'), id).toHaveText('STAR 사례');
    await expect(card.getByRole('link', { name: '사례 보기 →' }), id).toHaveAttribute('href', `#/projects/${id}?view=case`);
  }
  await expect(page.getByTestId('project-card')).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('설계 사례 카드는 전체 목록에서 설계 사례 배지, 데모 링크·기능 배지 없음', async ({ page }) => {
  await page.goto(hashUrl('/projects'));
  for (const id of DESIGN) {
    const card = page.locator(`[data-testid=project-card][data-id=${id}]`);
    await expect(card.getByTestId('case-badge'), id).toHaveText('설계 사례');
    await expect(card.getByText('실제 동작', { exact: true }), id).toHaveCount(0);
    await expect(card.getByText('시뮬레이션', { exact: true }), id).toHaveCount(0);
    await expect(card.getByRole('link', { name: /Live Demo/ }), id).toHaveCount(0);
  }
});

test('Home 대표 카드 중 사례가 있는 카드에 사례 보기 링크', async ({ page }) => {
  await page.goto(hashUrl('/'));
  const featuredIds = (JSON.parse(readFileSync('shared/content/profile.json', 'utf8')) as { featured: string[] }).featured;
  const withCase = readRegistry().entries.filter((e) => e.caseStudy && featuredIds.includes(e.id)).length;
  const links = page.getByTestId('featured').getByRole('link', { name: '사례 보기 →' });
  await expect(links).toHaveCount(withCase);
});

test('사례 상세: 데모·테스트 대신 사례 안내, 정리 중 문구 없음', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(hashUrl('/projects/candidate-grading-design'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('후보 평가 AI 등급 (설계 단계)');
  await expect(page.locator('.detail-section', { hasText: '정리 중입니다.' })).toHaveCount(0);
  await expect(page.getByText('이 프로젝트는 사례 소개만 제공합니다.')).toBeVisible();
  await expect(page.getByText('사례 카드는 데모가 없어 테스트 결과를 기록하지 않습니다.')).toBeVisible();
  await expect(page.locator('#features').getByText('시뮬레이션', { exact: true })).toHaveCount(0);
  // 설계 단계 사례는 런타임 AI 가 없다고 표시한다(aiUsage 빈 배열 → detail.noAi 문구).
  await expect(page.locator('#solution').getByText('런타임 AI 기능 없음', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('홈 집계의 구현 기능·자동화 수는 라이브 데모만 센다', async () => {
  const r = readRegistry();
  const demos = r.entries.filter((e) => e.type === 'live-demo');
  expect(r.stats.features).toBe(demos.flatMap((e) => e.features).length);
  expect(r.stats.automations).toBe(demos.reduce((n, e) => n + e.automations.length, 0));
  expect(r.stats.caseStudies).toBe(r.entries.filter((e) => e.type === 'case-study').length);
});

test('375px: STAR 사례 카드에 가로 넘침이 없다', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(hashUrl('/projects?type=case-study'));
  await expect(page.getByTestId('project-card')).toHaveCount(3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
