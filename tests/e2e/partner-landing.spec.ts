import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loadDenylist } from '@security/scanner/denylist';
import { createRules } from '@security/scanner/rules';
import { readQr } from '../../projects/web-apps/partner-landing/tests/qr-reader';
import { hashUrl, scanPage, trackErrors } from './helpers';

const DEMO = '/demo/partner-landing';
const open = (page: Page, query = 'seed=42') => page.goto(hashUrl(`${DEMO}?${query}`));
const landing = (page: Page) => page.getByTestId('pl-landing');
const kpi = (page: Page, id: string) => page.getByTestId(id).locator('dd');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** 오류 시나리오의 시뮬레이션 실패를 '다시 시도' 로 넘기며 target 이 보일 때까지 기다린다. */
async function recover(page: Page, target: Locator) {
  await expect(async () => {
    const retry = page.getByRole('button', { name: '다시 시도' }).first();
    if (await retry.isVisible()) await retry.click();
    await expect(target).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
}

/** 화면의 인라인 SVG QR(사방 여백 4모듈)을 모듈 행렬로 바꿔 독립 판독기로 읽는다. */
async function decodeOnScreenQr(page: Page): Promise<string> {
  const qr = page.getByTestId('pl-qr');
  const view = (await qr.getAttribute('viewBox'))!;
  const d = (await qr.locator('path').getAttribute('d'))!;
  const size = Number(view.split(' ')[2]) - 8;
  const m = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  for (const seg of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let k = 0; k < Number(seg[3]); k++) m[Number(seg[2]) - 4][Number(seg[1]) - 4 + k] = true;
  }
  return readQr(m).text;
}

/** 통계 탭으로 가서 담당자 행의 방문 수를 읽는다. */
async function managerVisits(page: Page, name: string): Promise<number> {
  await page.getByRole('tab', { name: '유입 통계' }).click();
  const row = page.getByRole('table', { name: '담당자별 유입·전환' }).getByRole('row').filter({ has: page.getByRole('cell', { name, exact: true }) });
  return Number(await row.getByRole('cell').nth(2).innerText());
}

/** 신청 폼을 이름(name) 속성으로 채운다(랜딩 언어와 무관). */
async function fillApplication(page: Page) {
  const form = page.locator('#pl-apply');
  await form.locator('input[name=company]').fill('Studio Sample-01');
  await form.locator('input[name=contact]').fill('Demo Contact 01');
  await form.locator('input[name=email]').fill('sample.team@example.com');
  await form.locator('select[name=contentType]').selectOption('Game');
  await form.locator('input[name=consent]').check();
  await form.locator('button[type=submit]').click();
}

test('추천 QR: 등록 → 코드·QR → 방문 시뮬레이션 → 일본어 랜딩·방문 기록 → 신청 → 전환 100%', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, 'seed=42&scenario=empty');
  await page.getByRole('tab', { name: '추천 QR' }).click();
  await expect(page.getByText('등록된 담당자가 없습니다')).toBeVisible();
  await page.getByLabel('담당자 이름(가상)').fill('Sample Owner');
  await page.getByRole('button', { name: '등록', exact: true }).click();
  await expect(page.locator('code', { hasText: /^sample-owner-01$/ })).toBeVisible();
  const qr = page.getByRole('img', { name: 'Sample Owner 담당자의 추천 링크 QR 코드' });
  await expect(qr).toBeVisible();
  await expect(qr.locator('path')).toHaveAttribute('d', /^M\d+ \d+h\d+v1h-\d+z/);
  await page.getByLabel('QR 랜딩 언어').selectOption('ja');
  await expect(page.getByTestId('pl-qr-link')).toHaveText('#/demo/partner-landing?ref=sample-owner-01&hl=ja');
  // 화면에 그린 QR(SVG path)을 인코더와 코드를 공유하지 않는 판독기로 읽어 담긴 링크를 확인한다.
  expect(await decodeOnScreenQr(page)).toBe('#/demo/partner-landing?ref=sample-owner-01&hl=ja');

  await page.getByRole('button', { name: '이 링크로 방문 시뮬레이션' }).click();
  await expect(page.getByTestId('pl-visit-status')).toContainText('방문 1건을 기록했습니다 · 코드 sample-owner-01 · 일본어'); // 언어 이름은 사이트 언어로
  await expect(landing(page)).toHaveAttribute('lang', 'ja');
  await expect(page).not.toHaveURL(/ref=/);
  await expect(page).toHaveURL(/scenario=empty/);

  await fillApplication(page);
  await expect(page.getByTestId('pl-apply-status')).toContainText('app-0001');
  await page.getByRole('tab', { name: '유입 통계' }).click();
  await expect(kpi(page, 'pl-kpi-visits')).toHaveText('1');
  await expect(kpi(page, 'pl-kpi-applications')).toHaveText('1');
  await expect(kpi(page, 'pl-kpi-rate')).toHaveText('100.0%');
  expect(errors).toEqual([]);
});

test('URL ?ref= 로 열면 방문 1건 기록 후 URL 에서 지우고, 새로고침해도 다시 세지 않는다', async ({ page }) => {
  await open(page);
  await expect(landing(page)).toBeVisible();
  const before = await managerVisits(page, 'Demo Manager A');
  await open(page, 'seed=42&ref=demo-manager-a-01&hl=en');
  await expect(page.getByTestId('pl-visit-status')).toContainText('방문 1건을 기록했습니다 · 코드 demo-manager-a-01 · 영어');
  await expect(landing(page)).toHaveAttribute('lang', 'en');
  await expect(page).not.toHaveURL(/ref=/);
  await page.reload();
  await expect(landing(page)).toBeVisible();
  expect(await managerVisits(page, 'Demo Manager A')).toBe(before + 1);
});

test('오류 시나리오: 신청 첫 제출 실패 → 다시 시도, 통계 첫 조회 실패 → 다시 시도', async ({ page }) => {
  await open(page, 'seed=42&scenario=error');
  await expect(landing(page)).toBeVisible();
  await fillApplication(page);
  const status = page.getByTestId('pl-apply-status');
  await expect(status).toContainText('저장하지 못했습니다');
  await expect(async () => {
    const retry = status.getByRole('button', { name: '다시 시도' });
    if (await retry.isVisible()) await retry.click();
    await expect(status).toContainText('신청서를 저장했습니다', { timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole('tab', { name: '유입 통계' }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await recover(page, page.getByTestId('pl-kpi-visits'));
});

test('빈 데이터: 담당자·방문 없음, 트래픽 발생은 담당자 등록 안내', async ({ page }) => {
  await open(page, 'seed=42&scenario=empty');
  await page.getByRole('tab', { name: '유입 통계' }).click();
  await expect(page.getByText('방문 기록이 없습니다')).toBeVisible();
  await page.getByRole('button', { name: '가상 트래픽 발생' }).click();
  await expect(page.getByText('먼저 담당자를 등록하세요.')).toBeVisible();
  await page.getByRole('tab', { name: '추천 QR' }).click();
  await expect(page.getByText('등록된 담당자가 없습니다')).toBeVisible();
});

test('가상 트래픽은 시드 기준 결정적: 재생성 후 다시 발생시켜도 같은 합계', async ({ page }) => {
  const visitsAfterTraffic = async () => {
    await page.getByRole('tab', { name: '유입 통계' }).click();
    const before = Number(await kpi(page, 'pl-kpi-visits').innerText());
    await page.getByRole('button', { name: '가상 트래픽 발생' }).click();
    await expect(kpi(page, 'pl-kpi-visits')).not.toHaveText(String(before));
    return kpi(page, 'pl-kpi-visits').innerText();
  };
  await open(page);
  await expect(landing(page)).toBeVisible();
  const first = await visitsAfterTraffic();
  await page.getByRole('button', { name: '재생성' }).click();
  await expect(landing(page)).toBeVisible();
  expect(await visitsAfterTraffic()).toBe(first);
});

test('통계 CSV 내보내기', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: '유입 통계' }).click();
  await expect(kpi(page, 'pl-kpi-visits')).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV 내보내기' }).click()]);
  expect(download.suggestedFilename()).toBe('partner-landing-stats-seed-42.csv');
  const text = readFileSync((await download.path())!, 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).trim().split('\r\n');
  expect(lines[0]).toBe('dimension,key,label,visits,applications,conversion_rate');
  const managerRows = await page.getByRole('table', { name: '담당자별 유입·전환' }).getByRole('row').count();
  expect(lines.filter((l) => l.startsWith('manager,'))).toHaveLength(managerRows - 1);
  expect(lines.filter((l) => l.startsWith('day,'))).toHaveLength(14);
  expect(lines.filter((l) => l.startsWith('lang,'))).toHaveLength(4);
});

test('모바일 375px: 랜딩(4개 언어)·추천 QR·통계에서 가로 넘침 없음', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  await open(page);
  await expect(landing(page)).toBeVisible();
  for (const name of ['한국어', 'English', '日本語', '中文']) {
    await page.getByRole('group', { name: '랜딩 언어' }).getByRole('button', { name, exact: true }).click();
    expect(await overflow(page), name).toBeLessThanOrEqual(0);
  }
  await page.getByRole('tab', { name: '추천 QR' }).click();
  await expect(page.getByTestId('pl-qr')).toBeVisible();
  expect(await overflow(page), 'qr').toBeLessThanOrEqual(0);
  await page.getByRole('tab', { name: '유입 통계' }).click();
  await expect(kpi(page, 'pl-kpi-visits')).toBeVisible();
  expect(await overflow(page), 'stats').toBeLessThanOrEqual(0);
});

test('외부 요청 0건 + 조작 후 화면·DOM·스토리지 금칙어 검사(사이트 한·영 × 랜딩 4개 언어)', async ({ page, baseURL }) => {
  test.setTimeout(150_000);
  const denylist = loadDenylist();
  expect(denylist, '금칙어 목록이 없습니다 (security/README.md 참조)').not.toBeNull();
  const rules = createRules({ urlHosts: [] });
  const external: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
  });

  // IndexedDB 에 실제 데이터(담당자·방문·신청·가상 트래픽)가 쌓인 뒤 검사하려고 먼저 조작한다.
  await open(page);
  await page.getByRole('tab', { name: '추천 QR' }).click();
  await page.getByLabel('담당자 이름(가상)').fill('Scan Owner');
  await page.getByRole('button', { name: '등록', exact: true }).click();
  await expect(page.locator('code', { hasText: /^scan-owner-05$/ })).toBeVisible();
  await page.getByRole('button', { name: '이 링크로 방문 시뮬레이션' }).click();
  await expect(page.getByTestId('pl-visit-status')).toContainText('방문 1건을 기록했습니다');
  await fillApplication(page);
  await expect(page.getByTestId('pl-apply-status')).toContainText('app-');
  await page.getByRole('button', { name: '데이터 추가' }).click();

  const findings: string[] = [];
  for (const lang of ['ko', 'en'] as const) {
    if (lang === 'en') await page.getByRole('button', { name: '영어로 보기' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await page.getByRole('tab').nth(0).click();
    for (const name of ['한국어', 'English', '日本語', '中文']) {
      await page.locator('.pl-lang').getByRole('button', { name, exact: true }).click();
      findings.push(...(await scanPage(page, `${lang} ${DEMO} landing-${name}`, denylist!, rules)));
    }
    for (const i of [1, 2]) {
      await page.getByRole('tab').nth(i).click();
      await page.waitForLoadState('networkidle');
      findings.push(...(await scanPage(page, `${lang} ${DEMO} tab${i}`, denylist!, rules)));
    }
  }
  expect(findings).toEqual([]);
  expect(external).toEqual([]);
});

test('형식이 틀린 코드는 코드 없는 방문으로 기록하고 주소를 정리한다(직접 유입 행)', async ({ page }) => {
  await open(page, 'seed=42&ref=Bad_Code&hl=zh');
  await expect(page.getByTestId('pl-visit-status')).toContainText('추천 코드 형식이 올바르지 않아 코드 없는 방문으로 기록했습니다.');
  await expect(landing(page)).toHaveAttribute('lang', 'zh');
  await expect(page).not.toHaveURL(/ref=|hl=/);
  await page.getByRole('tab', { name: '유입 통계' }).click();
  const direct = page.getByRole('table', { name: '담당자별 유입·전환' }).getByRole('row').filter({ hasText: '직접 유입(코드 없음)' });
  await expect(direct.getByRole('cell').nth(2)).toHaveText('1');
});
