import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { hashUrl, trackErrors } from './helpers';

const CASES = ['launch-calendar', 'agent-office', 'partner-outreach', 'revenue-analytics'];
const refs = Object.values(JSON.parse(readFileSync('tests/unit/registry/case-refs.json', 'utf8')) as Record<string, string[][]>).flat(2);

for (const id of CASES) {
  test(`${id}: 사례 보기 토글·주소·뒤로 가기·출처 배지·sha 없음`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(hashUrl(`/projects/${id}`));
    const group = page.getByRole('group', { name: '보기 선택' });
    await group.getByRole('button', { name: '사례 연구' }).click();
    await expect(page).toHaveURL(new RegExp(`#/projects/${id}\\?view=case$`));
    await expect(page.getByRole('heading', { level: 2, name: '상황' })).toBeVisible();
    await expect(page.locator('.source-badge', { hasText: '원본 업무' }).first()).toBeVisible();
    await expect(page.locator('.source-badge', { hasText: '공개 재구현' }).first()).toBeVisible();
    const toc = page.getByRole('navigation', { name: '목차' }).locator('button.toc-link');
    await expect(toc).toHaveCount(await page.locator('.detail-section').count());
    const html = await page.content();
    for (const r of refs) expect(html.includes(r), r).toBe(false);
    await page.goBack();
    await expect(group.getByRole('button', { name: '프로젝트 개요' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#summary')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('agent-office 결과는 업무 성과 측정 안 함, revenue-analytics 는 지표 카드', async ({ page }) => {
  await page.goto(hashUrl('/projects/agent-office?view=case'));
  await expect(page.locator('#result')).toContainText('업무 성과 측정 안 함');
  await page.goto(hashUrl('/projects/revenue-analytics?view=case'));
  await expect(page.locator('#result')).toContainText('95%');
  await expect(page.locator('#result')).toContainText('본인 제공');
  await expect(page.locator('#result')).not.toContainText('측정 방법 미제공');
});

test('launch-calendar 결과는 출시 일정 관리의 본인 제공 지표를 표시한다', async ({ page }) => {
  await page.goto(hashUrl('/projects/launch-calendar?view=case'));
  const result = page.locator('#result');
  await expect(result).toContainText('일평균 60분 → 2분 (58분 절감)');
  await expect(result).toContainText('본인 제공');
});

test('partner-outreach 결과는 개선 전 기준값임을 라벨·단위로 밝히고 본인 제공을 표기', async ({ page }) => {
  await page.goto(hashUrl('/projects/partner-outreach?view=case'));
  const result = page.locator('#result');
  await expect(result).toContainText('개선 전 업무 기준');
  await expect(result).toContainText('60+ 분/일');
  await expect(result).toContainText('본인 제공');
});

test('사례가 없는 프로젝트는 토글이 없고 ?view=case 를 무시한다', async ({ page }) => {
  await page.goto(hashUrl('/projects/market-watch?view=case'));
  await expect(page.getByRole('group', { name: '보기 선택' })).toHaveCount(0);
  await expect(page.locator('#summary')).toBeVisible();
});

for (const id of CASES) {
  test(`${id}: 사례 보기 가로 넘침 없음`, async ({ page }) => {
    await page.goto(hashUrl(`/projects/${id}?view=case`));
    await expect(page.getByRole('heading', { level: 2, name: '상황' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
  });
}
