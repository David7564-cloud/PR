import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loadDenylist } from '@security/scanner/denylist';
import { createRules } from '@security/scanner/rules';
import { hashUrl, scanPage, trackErrors } from './helpers';

const DEMO = '/demo/market-watch';
const COLLECT = '지금 실행: 외부 채널 랭킹 수집';
const open = (page: Page, query = 'seed=42') => page.goto(hashUrl(`${DEMO}?${query}`));
const snapshotTable = (page: Page) => page.getByRole('table', { name: /상위 100/ });
const tab = (page: Page, name: string) => page.getByRole('tab', { name });

/** 오류 시나리오의 무작위 타임아웃(라우터 20%)으로 오류 화면이 뜨면 '다시 시도'를 누르며 target 이 보일 때까지 기다린다. */
async function recover(page: Page, target: Locator) {
  await expect(async () => {
    const retry = page.getByRole('button', { name: '다시 시도' }).first();
    if (await retry.isVisible()) await retry.click();
    // 다시 읽기 실패는 마지막 화면을 둔 채 알림(StaleBanner)을 보인다. 알림이 사라질 때까지(최신 데이터) 기다린다.
    await expect(page.getByTestId('mw-stale')).toHaveCount(0, { timeout: 1_500 });
    await expect(target).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
}

/**
 * card 에 text 가 보일 때까지 랭킹 수집을 실행한다. 무작위 타임아웃은 핸들러 전에 결정되므로
 * 실패한 요청은 상태를 바꾸지 않는다 → 다시 누르면 된다.
 */
async function runCollectUntil(page: Page, card: Locator, text: string) {
  await expect(async () => {
    await recover(page, card);
    if (!((await card.textContent()) ?? '').includes(text)) {
      await page.getByRole('button', { name: COLLECT }).click({ timeout: 2_000 });
    }
    await expect(card).toContainText(text, { timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
}

test('랭킹 표·전일 대비·취급 판정·채널과 수집일 전환', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(page.getByRole('table', { name: 'Vela Hub (Demo) 상위 100 · 2026-06-29' })).toBeVisible();
  await expect(snapshotTable(page).getByRole('row')).toHaveCount(101);
  await expect(page.getByText(/판정 기준: 이름 유사도 0\.80 이상/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '전일 대비 변동' })).toBeVisible();
  await expect(page.getByRole('img', { name: /판정별 콘텐츠 수/ })).toBeVisible();
  await expect(snapshotTable(page).getByText('취급', { exact: true }).first()).toBeVisible();
  await page.getByLabel('채널', { exact: true }).selectOption({ label: 'Lattice Stream (Demo)' });
  await expect(page.getByRole('table', { name: 'Lattice Stream (Demo) 상위 100 · 2026-06-29' })).toBeVisible();
  await page.getByLabel('수집일', { exact: true }).selectOption('2026-06-20');
  await expect(page.getByRole('table', { name: 'Lattice Stream (Demo) 상위 100 · 2026-06-20' })).toBeVisible();
  await expect(page.getByText('비교 기준: 2026-06-19')).toBeVisible();
  expect(errors).toEqual([]);
});

test('관심 목록: 표에서 추가·새로고침 뒤 유지·툴바 데이터 추가·삭제', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  const first = snapshotTable(page).getByRole('button', { name: /^관심: /, pressed: false }).first();
  await expect(first).toBeVisible();
  const name = ((await first.getAttribute('aria-label')) ?? '').replace('관심: ', '');
  await first.click();
  await expect(snapshotTable(page).getByRole('button', { name: `관심: ${name}` })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await tab(page, '관심 목록').click();
  const watch = page.getByRole('table', { name: '관심 목록 · 기준 2026-06-29' });
  await expect(watch.getByRole('cell', { name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: '데이터 추가' }).click();
  await expect(watch.getByRole('row')).toHaveCount(3);
  await page.getByRole('button', { name: `관심 목록에서 삭제: ${name}` }).click();
  await expect(watch.getByRole('row')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('자동 수집: 실행 → 리포트 미리보기(발송 시뮬레이션) → 스냅샷 최신일 갱신', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await tab(page, '수집·상태').click();
  await expect(page.getByText('가상 시각 2026-06-30 08:00')).toBeVisible();
  const mail = page.getByTestId('mw-mail');
  await expect(mail).toContainText('[일일 리포트] 외부 채널 랭킹 변동 · 2026-06-29');
  await page.getByRole('button', { name: COLLECT }).click();
  await expect(page.getByText('외부 채널 랭킹 수집: 성공 (시도 1회)', { exact: true })).toBeVisible();
  await expect(mail).toContainText('[일일 리포트] 외부 채널 랭킹 변동 · 2026-06-30');
  await expect(mail).toContainText('market-team@example.com');
  await expect(page.getByText('발송 시뮬레이션 · 실제로 보내지 않습니다')).toBeVisible();
  await tab(page, '랭킹·변동').click();
  await expect(page.getByRole('table', { name: 'Vela Hub (Demo) 상위 100 · 2026-06-30' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('오류 시나리오: 지연 경고·회차 누락, 첫 수집 전 시도 실패 → 다시 실행해 회복', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page, 'seed=42&scenario=error');
  await tab(page, '수집·상태').click();
  const catalog = page.getByTestId('mw-job-catalog-sync');
  const collect = page.getByTestId('mw-job-rank-collect');
  await recover(page, catalog);
  await expect(catalog).toContainText('지연 경고');
  await expect(catalog).toContainText('연속 실패 3회');
  await expect(page.getByRole('table', { name: '실행 이력 (회차 누락 포함)' })).toContainText('회차 누락');
  await runCollectUntil(page, collect, '실패 중');
  await recover(page, collect);
  await expect(collect).toContainText('연속 실패 1회');
  await runCollectUntil(page, collect, '정상');
  await recover(page, collect);
  await expect(collect).toContainText('연속 실패 0회');
});

test('빈 데이터 시나리오는 빈 상태를 보인다', async ({ page }) => {
  await open(page, 'seed=42&scenario=empty');
  await expect(page.getByText('수집된 스냅샷이 없습니다')).toBeVisible();
  await tab(page, '관심 목록').click();
  await expect(page.getByText('관심 콘텐츠가 없습니다')).toBeVisible();
  await tab(page, '수집·상태').click();
  await expect(page.getByTestId('mw-job-rank-collect')).toContainText('기록 없음');
  await expect(page.getByText('아직 만든 리포트가 없습니다. 수집을 실행하면 리포트가 만들어집니다.')).toBeVisible();
});

test('스냅샷 CSV 내보내기', async ({ page }) => {
  await open(page);
  await expect(snapshotTable(page)).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV 내보내기' }).click()]);
  expect(download.suggestedFilename()).toBe('market-watch-mkt-2-2026-06-29-seed-42.csv');
  const file = await download.path();
  expect(file).toBeTruthy();
  const text = readFileSync(file!, 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).trim().split('\r\n');
  expect(lines[0]).toBe('rank,item_id,name,prev_rank,delta,judgement,score,matched_title');
  expect(lines).toHaveLength(101);
});

test('모바일 375px: 세 탭에서 가로 넘침 없음', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await open(page);
  await expect(snapshotTable(page)).toBeVisible();
  expect(await overflow(), 'snapshot').toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: '데이터 추가' }).click();
  await tab(page, '관심 목록').click();
  await expect(page.getByRole('table', { name: /관심 목록 · 기준/ })).toBeVisible();
  expect(await overflow(), 'watchlist').toBeLessThanOrEqual(0);
  await tab(page, '수집·상태').click();
  await expect(page.getByTestId('mw-mail')).toBeVisible();
  expect(await overflow(), 'automation').toBeLessThanOrEqual(0);
});

test('외부 요청 0건 + 조작 후 화면·DOM·스토리지 금칙어 검사(한·영)', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const denylist = loadDenylist();
  expect(denylist, '금칙어 목록이 없습니다 (security/README.md 참조)').not.toBeNull();
  const rules = createRules({ urlHosts: [] });
  const external: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
  });

  // IndexedDB 에 관심 목록·실행 이력이 실제로 쌓인 뒤 검사하려고 먼저 조작한다.
  await open(page);
  await snapshotTable(page).getByRole('button', { name: /^관심: /, pressed: false }).first().click();
  await expect(snapshotTable(page).getByRole('button', { name: /^관심: /, pressed: true })).toHaveCount(1);
  await page.getByRole('button', { name: '데이터 추가' }).click();
  await tab(page, '수집·상태').click();
  await page.getByRole('button', { name: COLLECT }).click();
  await expect(page.getByText('외부 채널 랭킹 수집: 성공 (시도 1회)', { exact: true })).toBeVisible();

  const findings: string[] = [];
  for (const lang of ['ko', 'en'] as const) {
    if (lang === 'en') await page.getByRole('button', { name: '영어로 보기' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    for (let i = 0; i < 3; i++) {
      await page.getByRole('tab').nth(i).click();
      // 조회 중 표시(LoadingState)가 사라질 때까지. 수집·상태 화면의 진행 알림(항상 있는 role=status)은 제외한다.
      await expect(page.getByRole('tabpanel').locator('.state[role=status]')).toHaveCount(0);
      findings.push(...(await scanPage(page, `${lang} ${DEMO} tab${i}`, denylist!, rules)));
    }
  }
  expect(findings).toEqual([]);
  expect(external).toEqual([]);
});
