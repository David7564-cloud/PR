import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loadDenylist } from '@security/scanner/denylist';
import { createRules } from '@security/scanner/rules';
import { hashUrl, scanPage, trackErrors } from './helpers';

const DEMO = '/demo/revenue-analytics';
const open = (page: Page, query = 'seed=42') => page.goto(hashUrl(`${DEMO}?${query}`));
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const asOf = (page: Page) => page.getByTestId('ra-asof');
const count = async (page: Page, kind: string) => Number(await page.getByTestId(`ra-count-${kind}`).getAttribute('data-count'));

/** 오류 시나리오의 시뮬레이션 실패를 '다시 시도' 로 넘기며 target 이 보일 때까지 기다린다. */
async function recover(page: Page, target: Locator) {
  await expect(async () => {
    const retry = page.getByRole('button', { name: '다시 시도' }).first();
    if (await retry.isVisible()) await retry.click();
    await expect(target).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
}

/** 샘플 CSV 를 내려받아 그 내용을 그대로 업로드하고 검증 보고서를 기다린다. 무작위 타임아웃이면 다시 시도한다. */
async function uploadSample(page: Page): Promise<string> {
  let csv = '';
  await expect(async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 3_000 }),
      page.getByRole('button', { name: '샘플 CSV 다운로드' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^revenue-analytics-sample-seed-\d+\.csv$/);
    csv = readFileSync((await download.path())!, 'utf8');
  }).toPass({ timeout: 30_000 });
  await expect(async () => {
    await page.getByLabel('CSV 파일 선택').setInputFiles({ name: 'sample.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
    await expect(page.getByTestId('ra-validation')).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return csv;
}

/** 적재 버튼을 눌러 검증 카드가 사라질 때까지(무작위 타임아웃이면 다시 누름). */
async function loadStaged(page: Page) {
  await expect(async () => {
    const button = page.getByTestId('ra-validation').getByRole('button', { name: /^적재 \(\d+행\)$/ });
    if (await button.isVisible()) await button.click();
    await expect(page.getByTestId('ra-validation')).toBeHidden({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

test('개요: 기준일·KPI·차트, 채널 필터, 화살표 키 탭 이동', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(asOf(page)).toHaveText('기준일 2026-06-23');
  await expect(page.getByTestId('ra-pending')).toBeVisible();
  await expect(page.getByRole('img', { name: /일별 합계 추이/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /유통 채널별 점유율/ })).toBeVisible();
  const total = page.getByTestId('ra-kpi-total');
  const before = await total.innerText();
  await page.getByRole('group', { name: '분석 조건' }).getByLabel('유통 채널').selectOption('mkt-2');
  await expect(total).not.toHaveText(before);
  await tab(page, '개요').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, '콘텐츠 랭킹')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, '콘텐츠 랭킹')).toBeFocused();
  expect(errors).toEqual([]);
});

test('데이터 파이프라인: 샘플 CSV → 업로드 → 검증 → 적재 → 대시보드 반영, 같은 파일 재업로드는 이미 적재됨', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(asOf(page)).toHaveText('기준일 2026-06-23');
  await tab(page, '데이터 파이프라인').click();
  await uploadSample(page);
  for (const kind of ['malformed', 'duplicate', 'existing', 'missing-day']) expect(await count(page, kind), kind).toBe(0);
  await expect(page.getByText('문제가 없습니다.')).toBeVisible();
  await loadStaged(page);
  const history = page.getByRole('table', { name: '적재 이력' });
  await expect(history.getByText('CSV 업로드')).toBeVisible();
  await expect(history.getByText('초기 적재')).toBeVisible();
  await tab(page, '개요').click();
  await expect(asOf(page)).toHaveText('기준일 2026-06-30');
  await expect(page.getByTestId('ra-pending')).toHaveCount(0);

  await tab(page, '데이터 파이프라인').click();
  await uploadSample(page);
  expect(await count(page, 'existing')).toBeGreaterThan(0);
  await expect(page.getByTestId('ra-validation').getByRole('button', { name: '적재 (0행)' })).toBeDisabled();
  expect(errors).toEqual([]);
});

test('오류 시나리오: 첫 조회 실패 → 다시 시도, 품질 경고, 문제 행 보고서와 부분 적재', async ({ page }) => {
  await open(page, 'seed=42&scenario=error');
  await expect(page.getByRole('alert').first()).toBeVisible();
  await recover(page, asOf(page));
  await expect(page.getByTestId('ra-quality')).toBeVisible();
  await tab(page, '데이터 파이프라인').click();
  await recover(page, page.getByRole('table', { name: '적재 이력' }));
  await uploadSample(page);
  expect(await count(page, 'malformed')).toBeGreaterThanOrEqual(3);
  expect(await count(page, 'duplicate')).toBeGreaterThanOrEqual(1);
  expect(await count(page, 'missing-day')).toBeGreaterThanOrEqual(1);
  await expect(page.getByRole('table', { name: '문제 행 목록' })).toBeVisible();
  await loadStaged(page);
  await recover(page, page.getByRole('table', { name: '적재 이력' }).getByText('CSV 업로드'));
});

test('빈 데이터 시나리오: 빈 상태, 샘플은 머리글만이라 파일 오류', async ({ page }) => {
  await open(page, 'seed=42&scenario=empty');
  await expect(page.getByText('적재된 매출 데이터가 없습니다')).toBeVisible();
  await tab(page, '데이터 파이프라인').click();
  await uploadSample(page);
  await expect(page.getByTestId('ra-file-error')).toHaveText('파일에 데이터 행이 없습니다.');
  await expect(page.getByTestId('ra-validation').getByRole('button', { name: '적재 (0행)' })).toBeDisabled();
});

test('랭킹: 검색·정렬·CSV 내보내기', async ({ page }) => {
  await open(page);
  await expect(asOf(page)).toBeVisible();
  await tab(page, '콘텐츠 랭킹').click();
  const table = page.getByRole('table', { name: /콘텐츠 랭킹/ });
  const rows = table.locator('tbody tr');
  const total = await rows.count();
  expect(total).toBeGreaterThan(1);
  const firstName = (await rows.first().locator('td').nth(1).innerText()).trim();
  await page.getByRole('searchbox', { name: '콘텐츠·파트너 검색' }).fill(firstName);
  await expect(rows).toHaveCount(1);
  await page.getByRole('searchbox', { name: '콘텐츠·파트너 검색' }).fill('');
  await expect(rows).toHaveCount(total);
  await table.getByRole('button', { name: /금액\(가상\)/ }).click();
  await expect(rows.last().locator('td').nth(1)).toHaveText(firstName);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '랭킹 CSV 내보내기' }).click()]);
  expect(download.suggestedFilename()).toBe('revenue-analytics-ranking-seed-42-2026-05-27-2026-06-23.csv');
  const text = readFileSync((await download.path())!, 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).trim().split('\r\n');
  expect(lines[0]).toBe('rank,content_id,content_name,partner,type,amount_virtual,units,share_pct,change_pct');
  expect(lines.length - 1).toBe(total);
});

test('신규 콘텐츠 규칙·프로모션 측정 방법이 화면에 있다', async ({ page }) => {
  await open(page);
  await expect(asOf(page)).toBeVisible();
  await tab(page, '신규 콘텐츠').click();
  await expect(page.getByTestId('ra-tier-rule')).toContainText('이 데모에서 정한 규칙');
  await expect(page.getByRole('table', { name: /신규 콘텐츠/ })).toBeVisible();
  await tab(page, '프로모션 효과').click();
  await expect(page.getByTestId('ra-campaign-method')).toContainText('상승률 =');
  await expect(page.getByRole('table', { name: '프로모션 전후 효과' }).locator('tbody tr').first()).toBeVisible();
  await expect(page.getByRole('img', { name: /전후 일평균/ })).toBeVisible();
});

test('주간 리포트: 인쇄 버튼과 인쇄용 CSS(가상 데이터 배너는 남김)', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __printed: number }).__printed = 0;
    window.print = () => {
      (window as unknown as { __printed: number }).__printed += 1;
    };
  });
  await open(page);
  await expect(asOf(page)).toBeVisible();
  await tab(page, '주간 리포트').click();
  const report = page.getByTestId('ra-weekly-report');
  await expect(report.getByRole('heading', { name: '주간 리포트 · 2026-06-17 ~ 2026-06-23' })).toBeVisible();
  await report.getByRole('button', { name: '인쇄' }).click();
  expect(await page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.toolbar')).toBeHidden();
  await expect(page.locator('.ra-tabs')).toBeHidden();
  await expect(report.locator('.ra-no-print')).toBeHidden();
  await expect(page.locator('.banner-synthetic')).toBeVisible();
  await expect(report).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('.site-header')).toBeVisible();
});

test('툴바 데이터 추가: 하루치 자동 수집, 새로고침 후 유지, 초기화하면 처음으로', async ({ page }) => {
  await open(page);
  await expect(asOf(page)).toHaveText('기준일 2026-06-23');
  await page.getByRole('button', { name: '데이터 추가' }).click();
  await expect(asOf(page)).toHaveText('기준일 2026-06-24');
  await page.reload();
  await expect(asOf(page)).toHaveText('기준일 2026-06-24');
  await tab(page, '데이터 파이프라인').click();
  await expect(page.getByRole('table', { name: '적재 이력' }).getByText('자동 수집')).toBeVisible();
  await page.getByRole('button', { name: '초기화' }).click();
  await tab(page, '개요').click();
  await expect(asOf(page)).toHaveText('기준일 2026-06-23');
});

test('모바일 375px: 모든 탭에서 가로 넘침 없음', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await open(page);
  await expect(asOf(page)).toBeVisible();
  for (const name of ['개요', '콘텐츠 랭킹', '신규 콘텐츠', '프로모션 효과', '데이터 파이프라인', '주간 리포트']) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
    if (name === '데이터 파이프라인') await uploadSample(page);
    expect(await overflow(), name).toBeLessThanOrEqual(0);
  }
});

test('외부 요청 0건 + 업로드·적재 후 화면·DOM·스토리지 금칙어 검사(한·영)', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const denylist = loadDenylist();
  expect(denylist, '금칙어 목록이 없습니다 (security/README.md 참조)').not.toBeNull();
  const rules = createRules({ urlHosts: [] });
  const external: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
  });

  // IndexedDB 에 실제 데이터가 쌓인 뒤 검사하려고 먼저 조작한다.
  await open(page);
  await expect(asOf(page)).toBeVisible();
  await page.getByRole('button', { name: '데이터 추가' }).click();
  await expect(asOf(page)).toHaveText('기준일 2026-06-24');
  await tab(page, '데이터 파이프라인').click();
  await uploadSample(page);
  await loadStaged(page);
  await uploadSample(page);

  const findings: string[] = [];
  for (const lang of ['ko', 'en'] as const) {
    if (lang === 'en') await page.getByRole('button', { name: '영어로 보기' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    const tabs = page.getByRole('tab');
    for (let i = 0; i < 6; i++) {
      await tabs.nth(i).click();
      findings.push(...(await scanPage(page, `${lang} ${DEMO} tab${i}`, denylist!, rules)));
    }
  }
  expect(findings).toEqual([]);
  expect(external).toEqual([]);
});
