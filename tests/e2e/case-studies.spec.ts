import { expect, test } from '@playwright/test';
import { hashUrl, readRegistry, trackErrors } from './helpers';

// 사용자 결정(2026-12-01): 사례 카드는 이 두 건만 싣는다.
const CASES = ['design-review-skill', 'candidate-grading-design'];

test('Case Studies: 사례 카드는 Case Study 배지만 있고 데모 링크·기능 배지가 없다', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(hashUrl('/case-studies'));
  await expect(page).toHaveURL(/#\/projects\?type=case-study$/);
  await expect(page.getByTestId('project-type-case-study')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('heading',{level:1})).toHaveText('Projects');
  for (const id of CASES) {
    const card = page.locator(`[data-testid=project-card][data-id=${id}]`);
    await expect(card, id).toHaveCount(1);
    await expect(card.getByTestId('case-badge'), id).toHaveText('Case Study');
    await expect(card.getByText('실제 동작', { exact: true }), id).toHaveCount(0);
    await expect(card.getByText('시뮬레이션', { exact: true }), id).toHaveCount(0);
    await expect(card.getByRole('link', { name: /Live Demo/ }), id).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('사례 상세: 15개 섹션, 데모·테스트 대신 사례 안내', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(hashUrl('/projects/candidate-grading-design'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('후보 평가 AI 등급 (설계 단계)');
  await expect(page.locator('.detail-section')).toHaveCount(15);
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
