import { expect, test, type Locator, type Page } from '@playwright/test';
import { loadDenylist } from '@security/scanner/denylist';
import { createPageRules, createStorageScanCache, hashUrl, scanPage, trackErrors } from './helpers';

const DEMO = '/demo/launch-calendar';
const LIST = '공개 일정 카드 목록';
/** 사이드바 페이지 링크 순서(PAGES). 영어 화면에서도 쓰려고 이름 대신 순서로 고른다. */
const PAGE_INDEX = { calendar: 0, todo: 1, sync: 2, history: 3, fields: 4 } as const;
type PageName = keyof typeof PAGE_INDEX;

const open = (page: Page, query = 'seed=42') => page.goto(hashUrl(`${DEMO}?${query}`));
const rows = (page: Page) => page.getByTestId('lc-row');
const rowOf = (page: Page, id: string) => page.locator(`[data-testid="lc-row"][data-card-id="${id}"]`);
const tileIn = (page: Page, segment: string, id: string) => page.locator(`[data-segment="${segment}"] [data-testid="lc-tile"][data-card-id="${id}"]`);
const toggle = (page: Page) => page.locator('.lc-sidebar-toggle');
const inboxItems = (page: Page, status?: string) => page.locator(status ? `[data-testid="lc-inbox-item"][data-status="${status}"]` : '[data-testid="lc-inbox-item"]');

/** 사이드바 페이지 링크로 옮긴다. 좁은 화면에서 접힌 서랍이면 먼저 연다. */
async function goPage(page: Page, name: PageName) {
  if ((await toggle(page).getAttribute('aria-expanded')) === 'false') await toggle(page).click();
  await page.locator('.lc-side-link').nth(PAGE_INDEX[name]).click();
}

/** 오류 시나리오의 시뮬레이션 실패를 '다시 시도' 로 넘기며 target 이 보일 때까지 기다린다. */
async function recover(page: Page, target: Locator) {
  await expect(async () => {
    const retry = page.getByRole('button', { name: '다시 시도' }).first();
    if (await retry.isVisible()) await retry.click();
    await expect(target).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
}

/** 페이지마다 내용이 그려졌는지 기다린다(불러오는 중 화면을 검사하지 않게). 캘린더는 보기 버튼까지만 보고, 보기마다는 호출한 쪽이 기다린다. */
async function waitReady(page: Page, name: PageName) {
  if (name === 'calendar') await expect(page.locator('.lc-views')).toBeVisible();
  else if (name === 'todo') await expect(page.locator('.lc-todo')).toBeVisible();
  else if (name === 'sync') await expect(page.getByTestId('lc-job')).toHaveCount(5);
  else if (name === 'history') await expect(page.getByTestId('lc-history-entry').first()).toBeVisible();
  else await expect(page.getByTestId('lc-field-row').first()).toBeVisible();
}

test('리스트: 열 머리 메뉴로 내림차순 정렬과 값 체크 필터, 조건 칩으로 지우기', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  const first = await rows(page).first().getAttribute('data-card-id');
  const dateMenu = page.getByRole('button', { name: '공개 예정일 열 메뉴' });
  await dateMenu.click();
  await page.getByRole('button', { name: '내림차순 정렬' }).click();
  await expect(page.locator('th', { has: dateMenu })).toHaveAttribute('aria-sort', 'descending');
  expect(await rows(page).first().getAttribute('data-card-id')).not.toBe(first);

  await page.getByRole('button', { name: '담당 열 메뉴' }).click();
  const owner = page.getByRole('combobox', { name: '담당 값 거르기' });
  await owner.fill('Demo Manager B');
  await owner.press('Enter');
  const chip = page.getByRole('button', { name: '조건 지우기: 담당: Demo Manager B' });
  await expect(chip).toBeVisible();
  const n = await rows(page).count();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(40);
  for (let i = 0; i < n; i++) await expect(rows(page).nth(i).getByRole('button', { name: /^담당 고치기: / })).toHaveText('Demo Manager B');
  await chip.click();
  await expect(rows(page)).toHaveCount(40);
  expect(errors).toEqual([]);
});

test('협업 상태를 진행으로 바꾸면 카드가 자동수집에서 큐레이션 구간으로 옮긴다', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  const autoTile = page.locator('[data-segment="auto"] [data-testid="lc-tile"]').first();
  await expect(autoTile).toBeVisible();
  const id = (await autoTile.getAttribute('data-card-id'))!;
  await rowOf(page, id).getByRole('button', { name: /^협업 상태 바꾸기: / }).click();
  await page.getByRole('menuitemradio', { name: '진행' }).click();
  await expect(tileIn(page, 'curated', id)).toBeVisible();
  await expect(tileIn(page, 'auto', id)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('여러 줄 선택 → 담당 일괄 변경 → 실행 취소 → 다시 실행', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  const ownerOf = (id: string) => rowOf(page, id).getByRole('button', { name: /^담당 고치기: / });
  const ids = [(await rows(page).nth(0).getAttribute('data-card-id'))!, (await rows(page).nth(1).getAttribute('data-card-id'))!];
  const before = [await ownerOf(ids[0]).innerText(), await ownerOf(ids[1]).innerText()];
  for (const id of ids) await rowOf(page, id).getByRole('checkbox', { name: /^선택: / }).check();
  await expect(page.getByText('2개 선택')).toBeVisible();
  const select = page.getByRole('combobox', { name: '담당 일괄 변경' });
  const managers = (await select.locator('option').allTextContents()).filter((o) => o.startsWith('Demo Manager'));
  const target = managers.find((m) => !before.includes(m))!;
  await select.selectOption({ label: target });
  await page.getByRole('button', { name: '담당 바꾸기' }).click();
  for (const id of ids) await expect(ownerOf(id)).toHaveText(target);

  await page.getByRole('button', { name: '실행 취소' }).click();
  for (const [k, id] of ids.entries()) await expect(ownerOf(id)).toHaveText(before[k]);
  await page.getByRole('button', { name: '다시 실행' }).click();
  for (const id of ids) await expect(ownerOf(id)).toHaveText(target);
  expect(errors).toEqual([]);
});

test('자동수집: 스토어 목록 수집 → 추출 → 검토의 병합 미리보기 → 승인하면 기존 카드에 합치고 카드 수는 그대로', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, 'seed=42&page=sync');
  await expect(page.getByTestId('lc-job')).toHaveCount(5);
  await page.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }).click();
  await expect(inboxItems(page)).toHaveCount(5);
  await page.getByRole('button', { name: '새 항목 모두 추출' }).click();
  await expect(inboxItems(page, 'new')).toHaveCount(0, { timeout: 20_000 });

  const item = inboxItems(page, 'extracted').filter({ hasText: '일치 후보:' }).first();
  await item.getByRole('button', { name: '검토·승인' }).click();
  const dialog = page.getByRole('dialog', { name: '소식 검토' });
  await expect(dialog.getByText(/^기존 카드 '.+' 에 합칩니다\(기준: (링크|상품 ID|이름·별칭)\)\.$/)).toBeVisible();
  await dialog.getByRole('button', { name: '승인하고 반영' }).click();
  await expect(page.getByText('승인해 카드에 반영했습니다.')).toBeVisible();
  await expect(inboxItems(page, 'approved').filter({ hasText: '기존 카드에 합침' })).toHaveCount(1);

  await goPage(page, 'calendar');
  await expect(rows(page)).toHaveCount(40);
  expect(errors).toEqual([]);
});

test('오류 시나리오: 뉴스 수집은 연속 실패 배지, 회의록 수집은 멈춤 배지, 수동 실행하면 연속 실패가 는다', async ({ page }) => {
  await open(page, 'seed=42&scenario=error&page=sync');
  await recover(page, page.getByTestId('lc-job').first());
  const news = page.locator('[data-testid="lc-job"][data-job-id="news-feed"]');
  await expect(news).toHaveAttribute('data-health', 'failing');
  await expect(news.getByText('연속 실패 2회')).toBeVisible();
  await expect(page.locator('[data-testid="lc-job"][data-job-id="meeting-feed"]')).toHaveAttribute('data-health', 'stalled');
  // 오류 시나리오의 무작위 시뮬레이션 타임아웃으로 실행 요청이나 다시 읽기가 실패하면 다시 시도한다.
  await expect(async () => {
    const retry = page.getByRole('button', { name: '다시 시도' }).first();
    if (await retry.isVisible()) await retry.click();
    if (await news.getByText('연속 실패 2회').isVisible()) await news.getByRole('button', { name: '지금 실행: 뉴스 수집' }).click();
    await expect(news.getByText(/^연속 실패 ([3-9]|\d{2,})회$/)).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 40_000 });
  await expect(news).toHaveAttribute('data-health', 'failing');
});

test('날짜를 고쳐 리스트 순서가 바뀌어도 포커스는 그 카드의 같은 칸에 남는다', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  const id = (await rows(page).first().getAttribute('data-card-id'))!;
  const cellButton = rowOf(page, id).getByRole('button', { name: /^공개 예정일 고치기: / });
  await cellButton.click();
  const input = rowOf(page, id).getByLabel(/^공개 예정일 고치기: /);
  await input.fill('2099-12-31');
  await input.press('Enter');
  // 날짜 미정 카드는 맨 뒤라, 고친 카드는 첫 줄에서 날짜 있는 카드의 끝으로 옮긴다.
  await expect(rows(page).first()).not.toHaveAttribute('data-card-id', id);
  await expect(cellButton).toBeFocused();
  expect(errors).toEqual([]);
});

test('필드 관리: 필드를 더하면 리스트 열 머리에 보인다', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, 'seed=42&page=fields');
  await expect(page.getByTestId('lc-field-row')).toHaveCount(1);
  await page.getByRole('button', { name: '필드 추가' }).click();
  const dialog = page.getByRole('dialog', { name: '새 필드' });
  await dialog.getByLabel('필드 이름').fill('Review note');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('필드를 더했습니다: Review note')).toBeVisible();
  await expect(page.getByTestId('lc-field-row')).toHaveCount(2);
  await goPage(page, 'calendar');
  await expect(rows(page)).toHaveCount(40);
  await expect(page.getByRole('button', { name: 'Review note 열 메뉴' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('AI 점수: 등급을 비운 카드에서 점수 계산 → 이 등급 적용하면 리스트의 등급이 바뀐다', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  // 등급이 이미 빈 카드는 '-' 를 골라도 바뀌지 않아(알림 없음) 등급이 있는 첫 줄을 쓴다.
  const grades = await page.locator('[data-testid="lc-row"]').evaluateAll((els) =>
    els.map((el) => [el.getAttribute('data-card-id'), el.querySelector('button[aria-label^="내부 등급 바꾸기: "]')?.textContent?.trim() ?? '']),
  );
  const id = grades.find(([, g]) => g !== '' && g !== '-')![0]!;
  const row = rowOf(page, id);
  const title = ((await row.getByRole('checkbox', { name: /^선택: / }).getAttribute('aria-label')) ?? '').replace(/^선택: /, '');
  const gradeButton = row.getByRole('button', { name: /^내부 등급 바꾸기: / });
  // 추정 등급(S~D)과 반드시 달라지도록 먼저 등급을 비운다.
  await gradeButton.click();
  await page.getByRole('menuitemradio', { name: '-', exact: true }).click();
  await expect(page.getByText(`${title} 카드를 바꿨습니다.`)).toBeVisible();

  await row.getByRole('button', { name: title, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: `카드 상세: ${title}` });
  await dialog.getByRole('tab', { name: 'AI 점수' }).click();
  await expect(dialog.getByTestId('ai-sim-badge')).toBeVisible();
  await dialog.getByRole('button', { name: '점수 계산' }).click();
  const estimated = dialog.getByText(/^추정 등급 [SABCD]$/);
  await expect(estimated).toBeVisible();
  const grade = (await estimated.innerText()).trim().slice(-1);
  await dialog.getByRole('button', { name: '이 등급 적용' }).click();
  await expect(dialog.getByText(`내부 등급을 ${grade} 로 바꿨습니다.`)).toBeVisible();
  await expect(dialog.getByRole('button', { name: '이 등급 적용' })).toBeDisabled();
  await dialog.getByRole('button', { name: '닫기' }).click();
  await expect(gradeButton).toContainText(grade);
  expect(errors).toEqual([]);
});

test('데스크톱 1440px: 사이드바·리스트·카드 패널이 나란히, 왼쪽과 오른쪽은 따로 스크롤, 사이드바를 접으면 본문이 넓어진다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '데스크톱 전용');
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  await expect(page.getByRole('navigation', { name: '출시 캘린더 메뉴' })).toBeVisible();
  const left = page.locator('.lc-left');
  const panel = page.getByRole('region', { name: '카드 패널' });
  const l = (await left.boundingBox())!;
  const p = (await panel.boundingBox())!;
  expect(p.x).toBeGreaterThanOrEqual(l.x + l.width - 1);
  expect(Math.abs(p.y - l.y)).toBeLessThan(2);
  for (const el of [left, panel]) expect(await el.evaluate((e) => getComputedStyle(e).overflowY)).toBe('auto');
  await panel.evaluate((e) => {
    e.scrollTop = 400;
  });
  expect(await panel.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  expect(await left.evaluate((e) => e.scrollTop)).toBe(0);
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  expect((await left.boundingBox())!.width).toBeGreaterThan(l.width);
});

/**
 * 팝업이 화면 안에 있고, 네 변 가운데의 안쪽 점이 모두 그 팝업에 닿는지(스크롤 영역에 잘리거나 다른 것에 가리지 않음).
 * 귀퉁이는 둥근 모서리라 바깥 요소가 잡히므로 변 가운데를 본다.
 */
async function fullyShown(popup: Locator): Promise<boolean> {
  return popup.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.left < 0 || r.bottom > window.innerHeight || r.right > document.documentElement.clientWidth) return false;
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    const pts = [
      [cx, r.top + 4],
      [cx, r.bottom - 4],
      [r.left + 4, cy],
      [r.right - 4, cy],
    ];
    return pts.every(([x, y]) => el.contains(document.elementFromPoint(x, y)));
  });
}

test('데스크톱 1280px: 리스트가 한두 줄이어도 열 머리 메뉴와 배지 메뉴가 스크롤 영역에 잘리지 않는다', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '데스크톱 전용');
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  const title = ((await rows(page).first().getByRole('checkbox', { name: /^선택: / }).getAttribute('aria-label')) ?? '').replace(/^선택: /, '');
  await page.getByRole('searchbox', { name: '검색', exact: true }).fill(title);
  await expect(async () => {
    const n = await rows(page).count();
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(2);
  }).toPass();

  await page.getByRole('button', { name: '담당 열 메뉴' }).click();
  const colMenu = page.getByRole('group', { name: '담당 열 메뉴' });
  await expect(colMenu).toBeVisible();
  expect(await fullyShown(colMenu)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(colMenu).toHaveCount(0);

  await rows(page).last().getByRole('button', { name: /^협업 상태 바꾸기: / }).click();
  const badgeMenu = page.getByRole('menu');
  await expect(badgeMenu).toBeVisible();
  expect(await fullyShown(badgeMenu)).toBe(true);
  // 잘리지 않은 메뉴의 마지막 항목을 실제로 누를 수 있다.
  await badgeMenu.getByRole('menuitemradio').last().click();
  await expect(badgeMenu).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('모바일 375px 영어: 서랍을 열면 접기 버튼이 서랍 안, 화면 안에 있다', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  const errors = trackErrors(page);
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  await page.getByRole('button', { name: '영어로 보기' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle(page)).toHaveText('Collapse menu');
  const vw = page.viewportSize()!.width;
  const b = (await toggle(page).boundingBox())!;
  const nav = (await page.getByRole('navigation', { name: 'Launch calendar menu' }).boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(vw);
  // 서랍 안(메뉴와 같은 폭 안쪽)에 있다.
  expect(b.x + b.width).toBeLessThanOrEqual(nav.x + nav.width + 1);
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  expect(errors).toEqual([]);
});

test('모바일 375px: 사이드바는 서랍, 리스트 아래에 카드 패널, 넓은 표는 표 안에서만 가로 스크롤, 모든 페이지·보기 가로 넘침 없음', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  const errors = trackErrors(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const nav = page.getByRole('navigation', { name: '출시 캘린더 메뉴' });
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(nav).toBeHidden();
  expect(await page.locator('.lc-list-wrap').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await overflow()).toBeLessThanOrEqual(0);
  const l = (await page.locator('.lc-left').boundingBox())!;
  const p = (await page.getByRole('region', { name: '카드 패널' }).boundingBox())!;
  expect(p.y).toBeGreaterThanOrEqual(l.y + l.height - 1);
  for (const view of ['월 캘린더', '통계']) {
    await page.getByRole('group', { name: '보기' }).getByRole('button', { name: view }).click();
    await expect(page.getByRole('group', { name: '보기' }).getByRole('button', { name: view })).toHaveAttribute('aria-pressed', 'true');
    expect(await overflow(), view).toBeLessThanOrEqual(0);
  }
  for (const [name, heading] of [['todo', '할 일'], ['sync', '동기화 현황'], ['history', '변경 이력'], ['fields', '필드 관리']] as const) {
    await toggle(page).click();
    await expect(nav).toBeVisible();
    await expect(page.locator('.lc-sidebar-backdrop')).toBeVisible();
    await nav.getByRole('button', { name: heading, exact: true }).click();
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await waitReady(page, name);
    expect(await overflow(), name).toBeLessThanOrEqual(0);
  }
  // 서랍 바깥의 어두운 막을 누르면 닫힌다(서랍 폭 밖, 접기 버튼 아래를 누른다).
  await toggle(page).click();
  await page.locator('.lc-sidebar-backdrop').click({ position: { x: 360, y: 400 } });
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  expect(errors).toEqual([]);
});

test('모바일 375px 키보드: 열린 서랍 밖 본문은 inert, Tab 은 서랍 안에서 돌고, Esc 는 닫고 펼치기 버튼으로 돌아온다', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  const errors = trackErrors(page);
  await open(page);
  await expect(rows(page)).toHaveCount(40);
  await toggle(page).focus();
  await page.keyboard.press('Enter');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.lc-main')).toHaveAttribute('inert', '');
  // 서랍 안 Tab 멈춤(접기 버튼 + 페이지 5 + 종류 3 + 칩 6 = 15)보다 많이 눌러도 포커스는 서랍 안에 있다.
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.lc-sidebar')), `Tab ${i + 1}`).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.lc-sidebar'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle(page)).toBeFocused();
  await expect(page.locator('.lc-main')).not.toHaveAttribute('inert', '');
  expect(errors).toEqual([]);
});

test('빈 시나리오는 빈 상태, 오류 시나리오는 첫 조회 실패 뒤 다시 시도하면 리스트', async ({ page }) => {
  await open(page, 'seed=42&scenario=empty');
  await expect(page.getByText('등록된 카드가 없습니다')).toBeVisible();
  await expect(page.getByRole('button', { name: '새 카드' })).toBeVisible();
  await open(page, 'seed=42&scenario=error');
  await recover(page, page.getByRole('table', { name: LIST }));
  await expect(rows(page)).toHaveCount(40);
});

test('외부 요청 0건, 콘솔 오류 0건, 페이지·보기마다 화면·DOM·스토리지 금칙어 검사(한·영)', async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const denylist = loadDenylist();
  expect(denylist, '금칙어 목록이 없습니다 (security/README.md 참조)').not.toBeNull();
  const rules = createPageRules();
  const external: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
  });

  // 저장소에 수신함·추출 결과가 쌓인 뒤 검사하려고 먼저 조작한다.
  await open(page, 'seed=42&page=sync');
  await expect(page.getByTestId('lc-job')).toHaveCount(5);
  await page.getByRole('button', { name: '지금 실행: 회의록 수집' }).click();
  await expect(inboxItems(page)).toHaveCount(5);
  await page.getByRole('button', { name: '새 항목 모두 추출' }).click();
  await expect(inboxItems(page, 'new')).toHaveCount(0, { timeout: 20_000 });

  const findings: string[] = [];
  const seen = createStorageScanCache();
  for (const lang of ['ko', 'en'] as const) {
    if (lang === 'en') await page.getByRole('button', { name: '영어로 보기' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    for (const name of Object.keys(PAGE_INDEX) as PageName[]) {
      await goPage(page, name);
      await expect(page.locator('.lc-side-link').nth(PAGE_INDEX[name])).toHaveAttribute('aria-current', 'page');
      await waitReady(page, name);
      if (name !== 'calendar') {
        findings.push(...(await scanPage(page, `${lang} ${DEMO} ${name}`, denylist!, rules, seen)));
        continue;
      }
      for (const [v, ready] of [[0, '.lc-list-view'], [1, '.lc-calendar'], [2, '.lc-stats']] as const) {
        await page.locator('.lc-views button').nth(v).click();
        await expect(page.locator(ready)).toBeVisible();
        findings.push(...(await scanPage(page, `${lang} ${DEMO} calendar view${v}`, denylist!, rules, seen)));
      }
    }
  }
  expect(findings).toEqual([]);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});
