import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loadDenylist } from '@security/scanner/denylist';
import { createPageRules, createStorageScanCache, hashUrl, scanPage, trackErrors } from './helpers';

const DEMO = '/demo/revenue-analytics';
const TAB_NAMES = ['개요', '파트너·콘텐츠', '국가·장르', '결제수단', '데일리', '신규 콘텐츠', '프로모션 효과', '데이터 파이프라인', '주간 리포트'];
const KPI_KEYS = ['total', 'avg', 'peak', 'days', 'buyers', 'arppu'];
/** 기본 기간(최근 1개월)과 첫 기준일 2026-06-23 으로 정해지는 분석 기간 */
const PERIOD = '2026-05-25 ~ 2026-06-23';
const RANKING_HEADER = 'rank,prev_rank,content_id,content_name,partner,type,amount_virtual,units,buyers,share_pct,change_pct';

const open = (page: Page, query = 'seed=42') => page.goto(hashUrl(`${DEMO}?${query}`));
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const asOf = (page: Page) => page.getByTestId('ra-asof');
const count = async (page: Page, kind: string) => Number(await page.getByTestId(`ra-count-${kind}`).getAttribute('data-count'));
const filterBar = (page: Page) => page.getByRole('region', { name: '분석 조건' });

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

test('개요: 기준일·KPI 6칸·추이 툴팁의 상위 콘텐츠, 화살표 키 탭 이동', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(asOf(page)).toHaveText('기준일 2026-06-23');
  await expect(page.getByTestId('ra-pending')).toBeVisible();
  for (const key of KPI_KEYS) await expect(page.getByTestId(`ra-kpi-${key}`), key).toBeVisible();
  await expect(page.getByTestId('ra-trend')).toContainText(`금액·구매자 추이 (${PERIOD}, 일 단위)`);

  await page.getByTestId('ra-trend').locator('.chart-plot').focus();
  await page.keyboard.press('End');
  const top = page.getByTestId('ra-tip-top');
  await expect(top).toBeVisible();
  const items = await top.locator('li').count();
  expect(items).toBeGreaterThan(0);
  expect(items).toBeLessThanOrEqual(10);

  await tab(page, '개요').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, '파트너·콘텐츠')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, '파트너·콘텐츠')).toBeFocused();
  await expect(page).toHaveURL(/tab=partners/);
  expect(errors).toEqual([]);
});

test('데스크톱 1440px: 개요 추이 차트가 콘텐츠 폭을 채운다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '데스크톱 전용');
  await open(page);
  const trend = page.getByTestId('ra-trend');
  await expect(trend.locator('.chart-plot svg')).toBeVisible();
  const [svg, content] = await Promise.all([trend.locator('.chart-plot svg').boundingBox(), trend.boundingBox()]);
  expect(svg!.width / content!.width).toBeGreaterThanOrEqual(0.9);
});

/**
 * 지금 보이는 탭의 차트 키트 그림마다: 11px 로 정한 글자(축·라벨·도넛 라벨·열지도 칸)의 실제 렌더 크기(계산된 font-size × svg 화면 폭 ÷ viewBox 폭),
 * 1열 칸(부모가 grid 가 아니거나 grid 열이 하나)에 놓였으면 칸 폭 대비 svg 폭(도넛은 정사각 상한 280px 이라 제외), 맨 아래 x축 라벨끼리 겹친 쌍 수.
 */
function chartMetrics(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<SVGSVGElement>('.chart-plot svg')).map((svg) => {
      const rect = svg.getBoundingClientRect();
      const scale = rect.width / svg.viewBox.baseVal.width;
      const small = svg.querySelectorAll<SVGTextElement>('text.chart-axis, text.chart-label, text.chart-donut-label, text.chart-heat-label');
      const fonts = Array.from(small).map((t) => parseFloat(getComputedStyle(t).fontSize) * scale);
      const texts = Array.from(svg.querySelectorAll<SVGTextElement>('text.chart-axis'));
      const fig = svg.closest('figure')!;
      const cell = fig.parentElement!;
      const cs = getComputedStyle(cell);
      const oneCol = !fig.classList.contains('chart-donut-wrap') && (cs.display !== 'grid' || cs.gridTemplateColumns.trim().split(/\s+/).length === 1);
      const bottomY = Math.max(...texts.map((t) => Number(t.getAttribute('y'))));
      const xs = texts
        .filter((t) => Number(t.getAttribute('y')) === bottomY)
        .map((t) => t.getBoundingClientRect())
        .sort((a, b) => a.left - b.left);
      const overlaps = xs.slice(1).filter((r, i) => r.left < xs[i].right).length;
      return { title: svg.querySelector('title')?.textContent ?? '', fonts, fill: oneCol ? rect.width / cell.clientWidth : null, overlaps };
    }),
  );
}

test('차트 키트: 축 글자는 데스크톱·모바일 모두 9~13px, 1열 차트는 칸 폭을 채우고 x축 라벨은 겹치지 않는다', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('ra-trend').locator('.chart-plot svg')).toBeVisible();
  for (const name of ['개요', '국가·장르', '결제수단', '파트너·콘텐츠']) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.chart-plot svg').first()).toBeVisible();
    const charts = await chartMetrics(page);
    expect(charts.length, name).toBeGreaterThan(0);
    for (const c of charts) {
      expect(c.fonts.length, `${name} ${c.title}`).toBeGreaterThan(0);
      for (const f of c.fonts) {
        expect(f, `${name} ${c.title} 축 글자`).toBeGreaterThanOrEqual(9);
        expect(f, `${name} ${c.title} 축 글자`).toBeLessThanOrEqual(13);
      }
      if (c.fill !== null) expect(c.fill, `${name} ${c.title} 칸 폭 대비`).toBeGreaterThanOrEqual(0.9);
      expect(c.overlaps, `${name} ${c.title} x축 라벨 겹침`).toBe(0);
    }
  }
});

test('필터 바: 채널·기간·단위가 주소에 남고 새로고침해도 같은 화면, 조건 초기화', async ({ page }) => {
  await open(page);
  await expect(asOf(page)).toBeVisible();
  const bar = filterBar(page);
  const total = page.getByTestId('ra-kpi-total');
  const days = page.getByTestId('ra-kpi-days');
  const week = bar.getByRole('group', { name: '기간' }).getByRole('button', { name: '1주', exact: true });
  const month = bar.getByRole('group', { name: '기간' }).getByRole('button', { name: '1개월', exact: true });
  const byMonth = bar.getByRole('group', { name: '집계 단위' }).getByRole('button', { name: '월', exact: true });
  await expect(month).toHaveAttribute('aria-pressed', 'true');
  const before = (await total.textContent())!;

  await bar.getByRole('combobox', { name: '유통 채널' }).click();
  await bar.getByRole('option', { name: '해외', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(total).not.toHaveText(before);
  await week.click();
  await byMonth.click();
  await expect(page).toHaveURL(/channels=ch-intl/);
  await expect(page).toHaveURL(/range=1w/);
  await expect(page).toHaveURL(/unit=month/);
  await expect(days).toContainText(/(^|\D)7일/);
  const filtered = (await total.textContent())!;

  await page.reload();
  await expect(asOf(page)).toBeVisible();
  await expect(total).toHaveText(filtered);
  await expect(days).toContainText(/(^|\D)7일/);
  await expect(week).toHaveAttribute('aria-pressed', 'true');
  await expect(byMonth).toHaveAttribute('aria-pressed', 'true');

  await bar.getByRole('button', { name: '조건 초기화' }).click();
  await expect(page).not.toHaveURL(/channels=|range=|unit=/);
  await expect(month).toHaveAttribute('aria-pressed', 'true');
  await expect(total).toHaveText(before);
});

test('주소 변경은 replace: 필터·탭을 바꾼 뒤 뒤로 가기는 데모 이전 페이지로 간다', async ({ page }) => {
  await page.goto(hashUrl('/'));
  await expect(page.locator('.site-header')).toBeVisible();
  await open(page);
  await expect(asOf(page)).toBeVisible();
  const bar = filterBar(page);
  await bar.getByRole('combobox', { name: '유통 채널' }).click();
  await bar.getByRole('option', { name: '해외', exact: true }).click();
  await page.keyboard.press('Escape');
  await bar.getByRole('group', { name: '집계 단위' }).getByRole('button', { name: '월', exact: true }).click();
  await tab(page, '국가·장르').click();
  await expect(page).toHaveURL(/channels=ch-intl/);
  await expect(page).toHaveURL(/unit=month/);
  await expect(page).toHaveURL(/tab=geo/);
  await page.goBack();
  await expect(page).not.toHaveURL(/revenue-analytics/);
});

test('모바일 375px: 파트너 막대를 누르면 상위 콘텐츠 미리보기가 그 파트너로 바뀐다', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  await open(page, 'seed=42&tab=partners');
  await expect(asOf(page)).toBeVisible();
  const heading = page.getByTestId('ra-partner-top').getByRole('heading');
  // 막대 차트의 데이터 표(막대와 같은 순서) 3행에서 파트너 이름을 읽고, 같은 순서의 막대를 누른다.
  const chart = page.locator('figure', { has: page.getByTestId('hbar-scroll') });
  const names = await chart.getByRole('rowheader', { includeHidden: true }).allTextContents();
  const index = 2;
  const name = names[index];
  expect(name, '데이터 표 3행의 파트너 이름').toBeTruthy();
  await expect(heading).not.toContainText(name);
  const bar = chart.getByTestId('hbar-scroll').locator('svg > g').nth(index);
  // 고르는 막대의 라벨이 표의 이름과 같은 줄인지 확인한다(긴 이름은 줄여 그린다).
  const label = ((await bar.locator('text').first().textContent()) ?? '').replace(/…$/, '');
  expect(label.length).toBeGreaterThan(0);
  expect(name.startsWith(label)).toBe(true);
  await bar.locator('rect').tap();
  await expect(heading).toContainText(name);
});

test('데이터 파이프라인: 샘플 CSV → 업로드 → 검증 → 적재 → 대시보드 반영, 재업로드는 이미 적재됨, 옛 5열 형식은 거절', async ({ page }) => {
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

  const old = 'date,content_id,channel_id,amount,units\r\n2026-07-01,ttl-001,ch-dom,100,5\r\n';
  await expect(async () => {
    await page.getByLabel('CSV 파일 선택').setInputFiles({ name: 'old-format.csv', mimeType: 'text/csv', buffer: Buffer.from(old, 'utf8') });
    await expect(page.getByTestId('ra-file-error')).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByTestId('ra-file-error')).toHaveText('필요한 열이 없습니다: payment_id, buyers, cancel_amount');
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

test('파트너·콘텐츠: 파트너 표, 10개씩 쪽 이동, 행 펼침, 기준 전환, 랭킹 CSV 11열', async ({ page }) => {
  await open(page);
  await expect(asOf(page)).toBeVisible();
  await tab(page, '파트너·콘텐츠').click();
  await expect(page.getByRole('table', { name: `파트너 랭킹 (${PERIOD})` })).toBeVisible();
  await expect(page.getByTestId('ra-partner-top')).toBeVisible();

  const countText = await page.getByTestId('ra-ranking-count').innerText();
  const n = Number(countText.match(/^(\d+)개 콘텐츠/)?.[1]);
  expect(n).toBeGreaterThan(10);
  const pages = Math.ceil(n / 10);
  const table = page.getByRole('table', { name: `콘텐츠 랭킹 (${PERIOD})` });
  await expect(page.getByText(`1 / ${pages} 쪽`, { exact: true })).toBeVisible();
  await expect(table.locator(':scope > tbody > tr')).toHaveCount(10);

  const expand = table.getByRole('button', { name: /일별 추이/ }).first();
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expand.click();
  await expect(expand).toHaveAttribute('aria-expanded', 'true');
  // 펼친 행 안 차트의 대체 표(tbody)까지 세지 않도록 직계 행만 센다.
  await expect(table.locator(':scope > tbody > tr')).toHaveCount(11);

  await page.getByRole('button', { name: '다음 쪽' }).click();
  await expect(page.getByText(`2 / ${pages} 쪽`, { exact: true })).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '랭킹 CSV 내보내기' }).click()]);
  expect(download.suggestedFilename()).toBe('revenue-analytics-ranking-seed-42-2026-05-25-2026-06-23.csv');
  const text = readFileSync((await download.path())!, 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).trim().split('\r\n');
  expect(lines[0]).toBe(RANKING_HEADER);
  expect(lines.length - 1).toBe(n);

  await page.getByRole('group', { name: '기준' }).getByRole('button', { name: '콘텐츠', exact: true }).click();
  await expect(page).toHaveURL(/basis=content/);
  await expect(page.getByRole('table', { name: `파트너 랭킹 (${PERIOD})` })).toHaveCount(0);
  await expect(table).toBeVisible();
});

test('국가·장르·결제수단·데일리: 기간 비중, 결제 합계, 일별 상세 30행', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(asOf(page)).toBeVisible();
  await tab(page, '국가·장르').click();
  await expect(page.getByTestId('ra-geo-share')).toHaveText(/^기간 비중: 국내 [\d.]+% · 해외 [\d.]+%$/);
  await tab(page, '결제수단').click();
  const paymentTotal = page.getByTestId('ra-payment-total');
  await expect(paymentTotal).toHaveText(/^합계 [\d,]+$/);
  // 합계 문장은 결제수단 요약 표 아래에 보인다.
  const summary = await page.getByRole('table', { name: `결제수단 요약 (${PERIOD})` }).boundingBox();
  const totalBox = await paymentTotal.boundingBox();
  expect(totalBox!.y).toBeGreaterThanOrEqual(summary!.y + summary!.height);
  await tab(page, '데일리').click();
  await expect(page.getByRole('table', { name: `일별 상세 (${PERIOD})` }).locator('tbody tr')).toHaveCount(30);
  expect(errors).toEqual([]);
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

test('모바일 375px: 탭 9개 모두 가로 넘침 없음', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await open(page);
  await expect(asOf(page)).toBeVisible();
  for (const name of TAB_NAMES) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
    if (name === '데이터 파이프라인') await uploadSample(page);
    expect(await overflow(), name).toBeLessThanOrEqual(0);
  }
});

test('외부 요청 0건 + 업로드·적재 후 화면·DOM·스토리지 금칙어 검사(한·영)', async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  const denylist = loadDenylist();
  expect(denylist, '금칙어 목록이 없습니다 (security/README.md 참조)').not.toBeNull();
  const rules = createPageRules();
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
  // 이 테스트 안에서만 쓰는 저장소 검사 캐시: 저장소 전체 내용이 이미 검사한 것과 같으면 다시 검사하지 않는다(화면과 저장소 경계는 매번 검사).
  const seen = createStorageScanCache();
  for (const lang of ['ko', 'en'] as const) {
    if (lang === 'en') await page.getByRole('button', { name: '영어로 보기' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(TAB_NAMES.length);
    for (let i = 0; i < TAB_NAMES.length; i++) {
      await tabs.nth(i).click();
      findings.push(...(await scanPage(page, `${lang} ${DEMO} tab${i}`, denylist!, rules, seen)));
    }
  }
  expect(findings).toEqual([]);
  expect(external).toEqual([]);
});

test.describe('기간 칸 키보드 입력(en-US 날짜 칸: 월·일·연도 순)', () => {
  test.use({ locale: 'en-US' });
  test('종료일·시작일에 숫자를 한 자씩 치면 친 날짜로 확정된다(Enter·칸 벗어남)', async ({ page }) => {
    await open(page);
    await expect(asOf(page)).toBeVisible();
    const bar = filterBar(page);
    const to = bar.getByLabel('종료일');
    await to.focus();
    await page.keyboard.type('06102026');
    await expect(to).toHaveValue('2026-06-10');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/range=custom/);
    await expect(page).toHaveURL(/to=2026-06-10/);
    const from = bar.getByLabel('시작일');
    await from.focus();
    await page.keyboard.type('06012026');
    await expect(from).toHaveValue('2026-06-01');
    // 연도 칸 다음 Tab 은 같은 입력의 달력 아이콘 칸으로 가므로, 입력을 벗어날 때까지 Tab 을 누른다(벗어날 때 확정).
    for (let i = 0; i < 3 && (await from.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
    await expect(from).not.toBeFocused();
    await expect(page).toHaveURL(/from=2026-06-01/);
    await expect(to).toHaveValue('2026-06-10');
    await expect(page.getByTestId('ra-kpi-days')).toContainText(/(^|\D)10일/);
  });

  test('치던 중 화살표 키로 범위 밖 값이 되어 지금 값으로 잘리면 칸을 지금 값으로 맞추고, 벗어나도 칸과 주소가 같다', async ({ page }) => {
    await open(page);
    await expect(asOf(page)).toBeVisible();
    const to = filterBar(page).getByLabel('종료일');
    // 종료일은 기준일(max)이다. 기준일 다음 날을 쳐서 범위 밖 초안을 만든다.
    await expect(to).toHaveValue('2026-06-23');
    await to.focus();
    await page.keyboard.type('0624');
    await expect(to).toHaveValue('2026-06-24');
    // 일 칸으로 돌아가 하루 올리면 2026-06-25 가 되고, 확정 때 max 로 잘려 지금 값과 같아진다.
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowUp');
    await expect(to).toHaveValue('2026-06-23');
    for (let i = 0; i < 3 && (await to.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
    await expect(to).not.toBeFocused();
    await expect(to).toHaveValue('2026-06-23');
    expect(page.url()).not.toMatch(/range=custom|[?&]to=/);
    await expect(page.getByTestId('ra-kpi-days')).toContainText(/(^|\D)30일/);
  });
});

test('쪽 이동: 끝 쪽에서 다음·이전 쪽 버튼을 눌러도 포커스가 그 버튼에 남는다', async ({ page }) => {
  await open(page, 'seed=42&tab=partners');
  await expect(asOf(page)).toBeVisible();
  const pageText = page.locator('.ra-pager [aria-live]');
  await expect(pageText).toHaveText(/^1 \/ (\d+) 쪽$/);
  const pages = Number((await pageText.textContent())!.match(/\/ (\d+)/)![1]);
  const next = page.getByRole('button', { name: '다음 쪽' });
  const prev = page.getByRole('button', { name: '이전 쪽' });
  await expect(prev).toHaveAttribute('aria-disabled', 'true');
  await next.focus();
  for (let i = 1; i < pages; i++) await page.keyboard.press('Enter');
  await expect(pageText).toHaveText(`${pages} / ${pages} 쪽`);
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(pageText).toHaveText(`${pages} / ${pages} 쪽`);
  await expect(next).toBeFocused();
  await prev.focus();
  for (let i = 1; i < pages; i++) await page.keyboard.press('Space');
  await expect(pageText).toHaveText(`1 / ${pages} 쪽`);
  await expect(prev).toBeFocused();
});

test('모바일 375px: Shift+Tab 으로 위로 돌아간 포커스가 고정 헤더 밑에 가리지 않는다', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  await open(page, 'seed=42&tab=partners');
  await expect(asOf(page)).toBeVisible();
  const where = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      const header = document.querySelector('.site-header');
      if (!el || el === document.body || !header) return null;
      return { top: el.getBoundingClientRect().top, headerBottom: header.getBoundingClientRect().bottom, name: (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).trim().slice(0, 40) };
    });
  await page.locator('#ra-tab-partners').focus();
  let stops = 0;
  for (; stops < 30; stops++) {
    await page.keyboard.press('Tab');
    if (!(await where())) break;
  }
  expect(stops).toBeGreaterThan(10);
  const hidden: string[] = [];
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Shift+Tab');
    const w = await where();
    if (!w) break;
    if (w.top < w.headerBottom - 0.5) hidden.push(`${w.name}: top ${w.top} < header ${w.headerBottom}`);
  }
  expect(hidden).toEqual([]);
});
