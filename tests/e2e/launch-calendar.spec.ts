import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loadDenylist } from '@security/scanner/denylist';
import { createRules } from '@security/scanner/rules';
import { hashUrl, scanPage, trackErrors } from './helpers';

const DEMO = '/demo/launch-calendar';
const cards = (page: Page) => page.getByTestId('lc-card');
const open = (page: Page, query = 'seed=42') => page.goto(hashUrl(`${DEMO}?${query}`));

/** 오류 시나리오의 시뮬레이션 실패(라우터의 무작위 타임아웃 포함)를 '다시 시도' 로 넘기며 target 이 보일 때까지 기다린다. */
async function recover(page: Page, target: Locator) {
  await expect(async () => {
    const retry = page.getByRole('button', { name: '다시 시도' }).first();
    if (await retry.isVisible()) await retry.click();
    await expect(target).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
}

/** 검토 대화상자에서 새 카드로 승인한다. 중복 후보가 있으면 확인을 체크한다(승인 직전 중복 검사). */
async function approveAsNew(page: Page) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('새 카드로 등록').check();
  const confirm = dialog.getByLabel('중복 후보가 있지만 새 카드로 등록합니다');
  const preChecked = await confirm.isVisible();
  if (preChecked) await confirm.check();
  await dialog.getByRole('button', { name: '승인하고 반영' }).click();
  if (!preChecked) {
    // 서버가 승인 직전 중복(DUPLICATE)으로 막으면 확인 체크가 나타난다. 그때는 체크해 다시 보낸다.
    const state = async () => ((await dialog.isVisible()) ? ((await confirm.isVisible()) ? 'confirm' : 'wait') : 'closed');
    await expect.poll(state, { timeout: 15_000 }).not.toBe('wait');
    if ((await state()) === 'confirm') {
      await confirm.check();
      await dialog.getByRole('button', { name: '승인하고 반영' }).click();
    }
  }
  await expect(dialog).toBeHidden({ timeout: 15_000 });
}

test('카드 생성·검증·수정·키보드 단계 변경·이력·삭제', async ({ page }, info) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(cards(page).first()).toBeVisible();
  await page.getByRole('button', { name: '새 카드' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog.getByText('필수 항목입니다.')).toBeVisible();
  await dialog.getByLabel('제목', { exact: true }).fill('Sample Card 01');
  await dialog.getByLabel('공개(예정)일').fill('2026-07-15');
  await dialog.getByLabel('단계', { exact: true }).selectOption('contract');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('section[data-stage=contract]').getByText('Sample Card 01')).toBeVisible();

  await page.getByRole('button', { name: '수정: Sample Card 01' }).click();
  await dialog.getByLabel('제목', { exact: true }).fill('Sample Card 02');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(page.locator('section[data-stage=contract]').getByText('Sample Card 02')).toBeVisible();

  // 키보드 대안: 단계 선택은 초안만 바꾸고(화살표 키로는 옮겨지지 않음) Enter 로 반영한다. 옮긴 뒤 포커스는 그 카드의 단계 선택.
  const move = page.getByLabel('단계 변경: Sample Card 02');
  await move.focus();
  await move.press('ArrowDown');
  await expect(page.locator('section[data-stage=contract]').getByText('Sample Card 02')).toBeVisible();
  await move.selectOption('preregister');
  await move.press('Enter');
  await expect(page.locator('section[data-stage=preregister]').getByText('Sample Card 02')).toBeVisible();
  await expect(page.getByLabel('단계 변경: Sample Card 02')).toBeFocused();

  // 드래그 앤 드롭으로 이동(카드 가운데의 단계 선택이 아니라 제목을 잡고 끈다).
  // 터치 환경에는 HTML5 드래그가 없으므로 모바일은 위의 단계 선택(키보드·터치 대안)만 검사한다.
  const dragged = info.project.name !== 'mobile';
  if (dragged) {
    await page
      .locator('[data-testid=lc-card]', { hasText: 'Sample Card 02' })
      .locator('h4')
      .dragTo(page.locator('section[data-stage=launched]'));
    await expect(page.locator('section[data-stage=launched]').getByText('Sample Card 02')).toBeVisible();
  }

  await page.getByRole('button', { name: '이력: Sample Card 02' }).click();
  await expect(page.getByTestId('lc-history-entry')).toHaveCount(dragged ? 4 : 3);
  await page.getByRole('dialog').getByRole('button', { name: '닫기' }).click();

  // 키보드로 삭제: 확인 뒤 포커스는 같은 열의 다른 카드 또는 열 제목에 남는다(본문으로 빠지지 않음).
  const stage = dragged ? 'launched' : 'preregister';
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: '삭제: Sample Card 02' }).focus();
  await page.keyboard.press('Enter');
  await expect(cards(page).filter({ hasText: 'Sample Card 02' })).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.closest('section[data-stage]')?.getAttribute('data-stage') ?? document.activeElement?.tagName))
    .toBe(stage);
  expect(errors).toEqual([]);
});

test('수신함: 동기화 → AI 추출 → 검토 승인 → 새 카드', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(cards(page).first()).toBeVisible();
  await page.getByRole('tab', { name: '수신함·동기화' }).click();
  await page.getByRole('button', { name: '새 소식 가져오기' }).click();
  await expect(page.getByTestId('lc-sync-live')).toContainText('성공', { timeout: 15_000 });
  const first = page.getByTestId('lc-inbox-item').first();
  await expect(first).toBeVisible();
  const item = page.locator(`[data-item-id="${await first.getAttribute('data-item-id')}"]`);
  await item.getByRole('button', { name: 'AI 추출' }).click();
  await expect(item).toHaveAttribute('data-status', 'extracted', { timeout: 15_000 });
  await expect(item.getByText('AI 시뮬레이션')).toBeVisible();
  await expect(item.getByText(/신뢰도 \d+%/)).toBeVisible();
  const title = (await item.getByTestId('lc-extracted-title').innerText()).trim();

  await page.getByRole('tab', { name: '단계 보드' }).click();
  await expect(cards(page).first()).toBeVisible();
  const before = await cards(page).filter({ hasText: title }).count();

  await page.getByRole('tab', { name: '수신함·동기화' }).click();
  await item.getByRole('button', { name: '검토·승인' }).click();
  await approveAsNew(page);
  await expect(item).toHaveAttribute('data-status', 'approved');

  await page.getByRole('tab', { name: '단계 보드' }).click();
  await expect(cards(page).filter({ hasText: title })).toHaveCount(before + 1);
  expect(errors).toEqual([]);
});

test('오류 시나리오: 첫 조회 실패 후 다시 시도, 동기화 자동 재시도', async ({ page }) => {
  await open(page, 'seed=42&scenario=error');
  await expect(page.getByRole('alert').first()).toBeVisible();
  await recover(page, cards(page).first());
  await page.getByRole('tab', { name: '수신함·동기화' }).click();
  // 수신함 조회도 라우터의 무작위 타임아웃을 맞을 수 있다.
  await recover(page, page.getByRole('button', { name: '새 소식 가져오기' }));
  await page.getByRole('button', { name: '새 소식 가져오기' }).click();
  const live = page.getByTestId('lc-sync-live');
  await expect(live).toContainText(/성공|실패/, { timeout: 20_000 });
  // 1차 시도는 항상 실패하므로 시도는 2회 이상이다(무작위 타임아웃 때문에 정확한 횟수는 단언하지 않는다).
  await expect(live).toContainText(/시도 [23]회/);
  const table = page.getByRole('table', { name: '동기화 실행 이력' });
  await expect(table).toBeVisible();
  await expect(table.getByText('시뮬레이션 타임아웃').first()).toBeVisible();
});

test('빈 데이터 시나리오는 빈 상태를 보인다', async ({ page }) => {
  await open(page, 'seed=42&scenario=empty');
  await expect(page.getByText('등록된 카드가 없습니다')).toBeVisible();
  await page.getByRole('tab', { name: '수신함·동기화' }).click();
  await expect(page.getByText('수신함이 비어 있습니다')).toBeVisible();
  await page.getByRole('button', { name: '새 소식 가져오기' }).click();
  await expect(page.getByTestId('lc-sync-live')).toContainText('성공', { timeout: 15_000 });
  await expect(page.getByTestId('lc-inbox-item')).toHaveCount(0);
});

test('URL 시드·툴바 시드 변경·새로고침 유지·초기화', async ({ page }) => {
  const banner = page.locator('.banner-synthetic');
  await open(page, 'seed=7');
  await expect(banner).toContainText('seed 7');
  // 시드 입력은 Enter·blur 때 반영된다.
  await page.getByLabel('시드').fill('9');
  await page.getByLabel('시드').press('Enter');
  await expect(banner).toContainText('seed 9');
  await expect(page).toHaveURL(/seed=9/);
  await expect(cards(page).first()).toBeVisible();
  await page.getByRole('button', { name: '새 카드' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('제목', { exact: true }).fill('Keep Card 01');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(cards(page).filter({ hasText: 'Keep Card 01' })).toHaveCount(1);
  await page.reload();
  await expect(cards(page).filter({ hasText: 'Keep Card 01' })).toHaveCount(1);
  await page.getByRole('button', { name: '초기화' }).click();
  await expect(banner).toContainText('seed 42');
  await expect(page).not.toHaveURL(/seed=/);
  await open(page, 'seed=9');
  await expect(cards(page).first()).toBeVisible();
  await expect(cards(page).filter({ hasText: 'Keep Card 01' })).toHaveCount(0);
});

test('CSV 내보내기', async ({ page }) => {
  await open(page);
  await expect(cards(page).first()).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV 내보내기' }).click()]);
  expect(download.suggestedFilename()).toBe('launch-calendar-seed-42.csv');
  const file = await download.path();
  expect(file).toBeTruthy();
  const text = readFileSync(file!, 'utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const lines = text.slice(1).trim().split('\r\n');
  expect(lines[0]).toBe('id,title,partner,content_type,stage,date,owner,note,source,updated_at');
  expect(lines.length - 1).toBe(await cards(page).count());
});

test('모바일 375px: 탭·대화상자에서 가로 넘침 없음', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await open(page);
  await expect(cards(page).first()).toBeVisible();
  expect(await overflow(), 'board').toBeLessThanOrEqual(0);
  await page.getByRole('tab', { name: '월 캘린더' }).click();
  await expect(page.locator('.lc-cal')).toBeVisible();
  expect(await overflow(), 'calendar').toBeLessThanOrEqual(0);
  await page.getByRole('tab', { name: '수신함·동기화' }).click();
  await page.getByRole('button', { name: '새 소식 가져오기' }).click();
  await expect(page.getByTestId('lc-inbox-item').first()).toBeVisible({ timeout: 15_000 });
  expect(await overflow(), 'inbox').toBeLessThanOrEqual(0);
  await page.getByRole('tab', { name: '단계 보드' }).click();
  await page.getByRole('button', { name: '새 카드' }).click();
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

  // IndexedDB 에 실제 데이터(카드·이력·수신함·동기화 이력)가 쌓인 뒤 검사하려고 먼저 조작한다.
  await open(page);
  await expect(cards(page).first()).toBeVisible();
  await page.getByRole('button', { name: '새 카드' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('제목', { exact: true }).fill('Scan Card 01');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: '데이터 추가' }).click();
  await page.getByRole('tab', { name: '수신함·동기화' }).click();
  await page.getByRole('button', { name: '새 소식 가져오기' }).click();
  await expect(page.getByTestId('lc-sync-live')).toContainText('성공', { timeout: 15_000 });
  await page.getByRole('button', { name: '새 항목 모두 추출' }).click();
  await expect(page.locator('[data-testid=lc-inbox-item][data-status=new]')).toHaveCount(0, { timeout: 30_000 });
  await page.locator('[data-testid=lc-inbox-item][data-status=extracted]').first().getByRole('button', { name: '검토·승인' }).click();
  await approveAsNew(page);

  const findings: string[] = [];
  for (const lang of ['ko', 'en'] as const) {
    if (lang === 'en') await page.getByRole('button', { name: '영어로 보기' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    for (let i = 0; i < 3; i++) {
      await page.getByRole('tab').nth(i).click();
      await page.waitForLoadState('networkidle');
      findings.push(...(await scanPage(page, `${lang} ${DEMO} tab${i}`, denylist!, rules)));
    }
  }
  expect(findings).toEqual([]);
  expect(external).toEqual([]);
});
