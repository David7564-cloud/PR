import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { sendOutcome } from '@projects/automation/partner-outreach/simulate';
import { loadDenylist } from '@security/scanner/denylist';
import { createRules } from '@security/scanner/rules';
import { hashUrl, scanPage, trackErrors } from './helpers';

const DEMO = '/demo/partner-outreach';
const open = (page: Page, query = 'seed=42') => page.goto(hashUrl(`${DEMO}?${query}`));
const lead = (page: Page, id: string) => page.locator(`[data-lead-id="${id}"]`);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const leadRow = (page: Page, status: string) => page.locator('tr', { has: page.locator(`[data-lead-id][data-status="${status}"]`) }).first();

/**
 * 처리 중 버튼은 disabled 가 아니라 aria-disabled(포커스 유지)이고 누름을 무시한다. Playwright 는 aria-disabled 를 기다리지 않으므로
 * 앞선 처리가 끝날 때까지 기다린 뒤 누른다.
 */
async function press(target: Locator) {
  await expect(target).not.toHaveAttribute('aria-disabled', 'true', { timeout: 30_000 });
  await target.click();
}

/** 오류 시나리오의 시뮬레이션 실패를 '다시 시도' 로 넘기며 target 이 보일 때까지 기다린다. */
async function recover(page: Page, target: Locator) {
  await expect(async () => {
    const retry = page.getByRole('button', { name: '다시 시도' }).first();
    if (await retry.isVisible()) await retry.click();
    // 다시 읽기 실패는 마지막 화면을 둔 채 알림(StaleBanner)을 보인다. 알림이 사라질 때까지(최신 데이터) 기다린다.
    await expect(page.getByTestId('po-stale')).toHaveCount(0, { timeout: 1_500 });
    await expect(target).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
}

/** 빈 데이터 시나리오에 가상 후보 n건을 넣고 수집·제외 매칭까지 진행한다(모두 '초안 대기'). */
async function preparedEmpty(page: Page, n: number) {
  await open(page, 'seed=42&scenario=empty');
  await expect(page.getByText('가상 소스에 후보가 없습니다')).toBeVisible();
  for (let i = 1; i <= n; i++) {
    await page.getByRole('button', { name: '데이터 추가' }).click();
    await expect(page.getByText(`가상 소스 ${i}건 대기`)).toBeVisible();
  }
  await press(button(page, '후보 수집 실행'));
  await expect(lead(page, `extra-${String(n).padStart(3, '0')}`)).toHaveAttribute('data-status', 'collected');
  await press(button(page, '제외 매칭 실행'));
  await expect(lead(page, 'extra-001')).toHaveAttribute('data-status', 'ready');
}

test('개인정보 안내 · 수집 · 제외 매칭 · 단계 필터 · 검색', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(page.getByTestId('po-pii')).toContainText('전화번호');
  for (let i = 0; i < 3; i++) await press(button(page, '후보 수집 실행'));
  await expect(page.getByText('가상 소스 0건 대기')).toBeVisible();
  await press(button(page, '제외 매칭 실행'));
  await expect(button(page, '수집됨 0')).toBeVisible();

  const excludedChip = page.getByRole('button', { name: /^제외됨 [1-9]/ });
  await excludedChip.click();
  await expect(excludedChip).toHaveAttribute('aria-pressed', 'true');
  const statuses = await page.locator('[data-lead-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')));
  expect(statuses.length).toBeGreaterThan(0);
  expect([...new Set(statuses)]).toEqual(['excluded']);

  await page.getByRole('button', { name: /^열기: / }).first().click();
  await expect(page.getByTestId('po-match')).toContainText('일치해 제외했습니다');
  await page.getByRole('dialog').getByRole('button', { name: '닫기' }).click();

  await page.getByRole('button', { name: /^전체 / }).click();
  await page.getByRole('searchbox', { name: '후보 검색' }).fill('zzz-none');
  await expect(page.getByText('조건에 맞는 후보가 없습니다')).toBeVisible();
  expect(errors).toEqual([]);
});

test('AI 초안(일본어 재생성) → 사람 수정 → 승인 → dry-run → 시뮬레이션 발송', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  await preparedEmpty(page, 4);
  await press(button(page, 'AI 초안 일괄 생성'));
  // 일괄 초안은 후보마다 MockLLM 을 두 번 부르고(지연 150~450ms) 끝난 뒤 한 번에 목록을 다시 읽는다. 상태를 보기 전에
  // 일괄 처리의 끝(완료 토스트)을 기다린다. 기본 5초 단언이 부하가 걸린 전체 실행에서 끝나기 전에 시간 초과되던 경합.
  await expect(page.getByText('초안 3건 생성 (AI 시뮬레이션 · MockLLM)', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(lead(page, 'extra-003')).toHaveAttribute('data-status', 'drafted');
  await expect(lead(page, 'extra-004')).toHaveAttribute('data-status', 'ready');

  await page.getByRole('button', { name: /^열기: / }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('AI 시뮬레이션', { exact: true })).toBeVisible();
  await dialog.getByLabel('초안 언어').selectOption('ja');
  await press(dialog.getByRole('button', { name: '다시 생성' }));
  await expect(dialog.getByLabel('본문')).toHaveAttribute('lang', 'ja');
  await expect(dialog.getByLabel('본문')).toHaveValue(/ご担当者様/);

  await dialog.getByLabel('제목', { exact: true }).fill('Edited subject 01');
  await expect(dialog.getByRole('button', { name: '승인 (발송 대기열로)' })).toBeDisabled();
  await press(dialog.getByRole('button', { name: '수정 저장' }));
  await expect(dialog.getByText('사람이 수정함')).toBeVisible();
  await press(dialog.getByRole('button', { name: '승인 (발송 대기열로)' }));
  await expect(lead(page, 'extra-001')).toHaveAttribute('data-status', 'approved');
  // 좁은 화면에서는 방금 뜬 토스트(수정 저장·승인)가 대화상자 아래쪽 닫기 버튼을 가린다 → 키보드(Escape)로 닫는다.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await press(button(page, '발송 큐 실행'));
  await expect(page.getByText('dry-run: 1건 발송 예정 (상태 변경 없음 · 실제로 보내지 않음)')).toBeVisible();
  await expect(lead(page, 'extra-001')).toHaveAttribute('data-status', 'approved');

  page.once('dialog', (d) => void d.accept());
  const dryRun = page.getByLabel(/dry-run/);
  await press(dryRun);
  await expect(dryRun).not.toBeChecked();
  // 발송 결과는 (seed, 후보, 주소)로 정해진다. 주소는 표에서 읽는다.
  const email = (await page.locator('tr', { has: lead(page, 'extra-001') }).locator('td').nth(4).textContent())!.trim();
  await press(button(page, '발송 큐 실행'));
  const expected = sendOutcome(42, 'empty', 'extra-001', email, 1) === 'delivered' ? 'sent' : 'bounced';
  await expect(lead(page, 'extra-001')).toHaveAttribute('data-status', expected);
  await expect(page.getByTestId('po-today')).toContainText('1/5');
  expect(errors).toEqual([]);
});

test('오류 시나리오: 발송 큐 자동 재시도와 실행 이력', async ({ page }) => {
  await open(page, 'seed=42&scenario=error');
  await recover(page, button(page, '발송 큐 실행'));
  await press(button(page, '발송 큐 실행'));
  const live = page.getByTestId('po-run-live');
  await expect(live).toContainText(/성공|실패/, { timeout: 20_000 });
  await expect(live).toContainText(/시도 [23]회/);
  const table = page.getByRole('table', { name: '작업 실행 이력' });
  await expect(table).toBeVisible();
  await expect(table.getByText('시뮬레이션 타임아웃').first()).toBeVisible();
});

test('빈 데이터 시나리오: 후보 없음 안내, 수집 비활성', async ({ page }) => {
  await open(page, 'seed=42&scenario=empty');
  await expect(page.getByText('가상 소스에 후보가 없습니다')).toBeVisible();
  await expect(button(page, '후보 수집 실행')).toHaveAttribute('aria-disabled', 'true');
});

test('URL 시드 · 새로고침 유지 · 초기화', async ({ page }) => {
  const banner = page.locator('.banner-synthetic');
  await open(page, 'seed=7');
  await expect(banner).toContainText('seed 7');
  await press(button(page, '후보 수집 실행'));
  await expect(page.getByText('가상 소스 16건 대기')).toBeVisible();
  const count = await page.locator('[data-lead-id]').count();
  expect(count).toBeGreaterThan(0);
  await page.reload();
  await expect(page.locator('[data-lead-id]')).toHaveCount(count);
  await page.getByRole('button', { name: '초기화' }).click();
  await expect(banner).toContainText('seed 42');
  await expect(page).not.toHaveURL(/seed=/);
  await expect(page.getByText('아직 수집한 후보가 없습니다')).toBeVisible();
});

test('CSV 내보내기', async ({ page }) => {
  await open(page);
  await press(button(page, '후보 수집 실행'));
  await expect(page.getByText('가상 소스 16건 대기')).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV 내보내기' }).click()]);
  expect(download.suggestedFilename()).toBe('partner-outreach-seed-42.csv');
  const file = await download.path();
  expect(file).toBeTruthy();
  const text = readFileSync(file!, 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).trim().split('\r\n');
  expect(lines[0]).toBe('id,name,source,region,language,content_type,status,email,match_partner,match_score,send_attempts,last_bounce,updated_at');
  expect(lines.length - 1).toBe(await page.locator('[data-lead-id]').count());
});

test('모바일 375px: 파이프라인·표·대화상자 가로 넘침 없음', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await open(page);
  await expect(button(page, '후보 수집 실행')).toBeVisible();
  expect(await overflow(), 'pipeline').toBeLessThanOrEqual(0);
  await press(button(page, '후보 수집 실행'));
  await expect(page.getByText('가상 소스 16건 대기')).toBeVisible();
  expect(await overflow(), 'table').toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: /^열기: / }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await overflow(), 'dialog').toBeLessThanOrEqual(0);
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

  // IndexedDB 에 초안(여러 언어)·승인·실행 이력이 쌓인 뒤 검사하려고 먼저 조작한다.
  await open(page);
  await press(button(page, '후보 수집 실행'));
  await expect(page.getByText('가상 소스 16건 대기')).toBeVisible();
  await press(button(page, '제외 매칭 실행'));
  await expect(button(page, '수집됨 0')).toBeVisible();
  await press(button(page, 'AI 초안 일괄 생성'));
  await expect(page.getByText(/^초안 \d+건 생성/)).toBeVisible({ timeout: 30_000 });
  await leadRow(page, 'drafted').locator('button.po-link').click();
  const dialog = page.getByRole('dialog');
  await press(dialog.getByRole('button', { name: '승인 (발송 대기열로)' }));
  await expect(dialog.getByTestId('po-dialog-status')).toHaveAttribute('data-status', 'approved');
  await dialog.getByRole('button', { name: '닫기' }).click();
  await press(button(page, '발송 큐 실행'));
  await expect(page.getByText(/^dry-run: \d+건 발송 예정/)).toBeVisible();

  const findings: string[] = [];
  for (const lang of ['ko', 'en'] as const) {
    if (lang === 'en') await page.getByRole('button', { name: '영어로 보기' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    findings.push(...(await scanPage(page, `${lang} ${DEMO}`, denylist!, rules)));
    // 초안 본문이 DOM 에 나온 상태(대화상자)도 검사한다.
    await leadRow(page, 'approved').locator('button.po-link').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    findings.push(...(await scanPage(page, `${lang} ${DEMO} dialog`, denylist!, rules)));
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  }
  expect(findings).toEqual([]);
  expect(external).toEqual([]);
});
