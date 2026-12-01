import { expect, test, type Locator, type Page } from '@playwright/test';
import { loadDenylist } from '@security/scanner/denylist';
import { createRules } from '@security/scanner/rules';
import { hashUrl, scanPage, trackErrors } from './helpers';

const DEMO = '/demo/agent-office';
const SCHEDULE = '공개 일정 보드에서 마감 임박 카드를 정리해 줘';
const open = (page: Page, query = 'seed=42') => page.goto(hashUrl(`${DEMO}?${query}`));
const agents = (page: Page) => page.getByTestId('ao-agent');
const turns = (page: Page) => page.getByTestId('ao-turn');

async function send(page: Page, text: string) {
  await page.getByLabel('지시 입력').fill(text);
  await page.getByRole('button', { name: /^(보내기|이어서 보내기)$/ }).click();
}

/** 오류 시나리오의 시뮬레이션 실패를 '다시 시도' 로 넘기며 target 이 보일 때까지 기다린다. */
async function recover(page: Page, target: Locator) {
  await expect(async () => {
    const retry = page.getByRole('button', { name: '다시 시도' }).first();
    if (await retry.isVisible()) await retry.click();
    await expect(target).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
}

test('예시 지시 → 라우팅 점수 → 키보드로 승인 → 실행 타임라인 → 결과 → 이어가기 → 새로고침 후 세션 다시 열기', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await expect(agents(page)).toHaveCount(4);
  await expect(page.getByRole('log', { name: '대화 기록' })).toBeVisible();
  await page.locator('[data-sample=schedule]').click();
  await page.getByRole('button', { name: '보내기' }).click();
  const first = turns(page).first();
  await expect(first).toHaveAttribute('data-status', 'planned');
  await expect(first.getByTestId('ao-route')).toHaveAttribute('data-selected-id', 'launch-calendar');
  await expect(first.getByRole('table', { name: /프로젝트 점수/ })).toBeVisible();
  await expect(page.locator('[data-testid=ao-agent][data-status=waiting]')).toHaveCount(4);
  // 새 지시를 보내면 포커스는 새 턴 제목으로 간다.
  await expect(first.getByRole('heading', { level: 3, name: '지시 1' })).toBeFocused();

  // 키보드로 승인: Tab 으로 승인 버튼까지 가서 Enter
  const approve = first.getByRole('button', { name: '승인하고 실행' });
  await approve.focus();
  await page.keyboard.press('Enter');
  await expect(first).toHaveAttribute('data-status', 'done', { timeout: 20_000 });
  await expect(first.getByTestId('ao-step')).toHaveCount(4);
  await expect(first.getByTestId('ao-summary')).toContainText('4/4');
  // 실행이 끝나면 포커스는 결과 요약으로 간다(본문으로 빠지지 않음).
  await expect(first.getByTestId('ao-summary')).toBeFocused();
  await expect(page.locator('[data-testid=ao-agent][data-status=idle]')).toHaveCount(4);
  await expect(page.locator('[data-testid=ao-graph-node][data-node=result]')).toHaveAttribute('data-state', 'done');

  await first.getByRole('button', { name: '이 세션에 이어서 지시' }).click();
  await expect(page.getByLabel('지시 입력')).toBeFocused();
  await send(page, '이어서 부탁해');
  await expect(turns(page)).toHaveCount(2);
  await expect(turns(page).nth(1).getByTestId('ao-route')).toHaveAttribute('data-selected-id', 'launch-calendar');

  await page.reload();
  await page.getByTestId('ao-session').first().click();
  await expect(turns(page)).toHaveCount(2);
  await expect(turns(page).nth(1)).toHaveAttribute('data-status', 'planned');
  expect(errors).toEqual([]);
});

test('계획 수정(대상 변경·QA 제외) 후 실행, 새 세션은 반려', async ({ page }) => {
  await open(page);
  await expect(agents(page)).toHaveCount(4);
  await send(page, SCHEDULE);
  const turn = turns(page).first();
  await expect(turn).toHaveAttribute('data-status', 'planned');
  await turn.getByRole('button', { name: '계획 수정' }).click();
  const dialog = page.getByRole('dialog', { name: '계획 수정' });
  await dialog.getByLabel('대상 프로젝트').selectOption({ index: 1 });
  await dialog.getByRole('checkbox').nth(2).uncheck();
  await dialog.getByRole('button', { name: '수정 저장' }).click();
  await expect(dialog).toBeHidden();
  await expect(turn.getByText('사람이 수정함')).toBeVisible();
  await expect(turn.locator('[data-testid=ao-plan] [data-step-id=step-3]')).toHaveAttribute('data-skipped', 'true');
  await turn.getByRole('button', { name: '승인하고 실행' }).click();
  await expect(turn).toHaveAttribute('data-status', 'done', { timeout: 20_000 });
  await expect(turn.locator('[data-testid=ao-step][data-step-id=step-3]')).toHaveAttribute('data-status', 'skipped');
  await expect(turn.getByTestId('ao-summary')).toContainText('3/3');

  await page.getByRole('button', { name: '새 세션' }).click();
  await send(page, SCHEDULE);
  await expect(page.getByTestId('ao-session')).toHaveCount(2);
  const fresh = turns(page).first();
  await expect(fresh).toHaveAttribute('data-status', 'planned');
  await fresh.getByRole('button', { name: '반려' }).click();
  await expect(fresh).toHaveAttribute('data-status', 'rejected');
  await expect(page.locator('[data-testid=ao-agent][data-status=idle]')).toHaveCount(4);
  // 반려 뒤 다음 행동(새 지시 입력)으로 포커스.
  await expect(page.getByLabel('지시 입력')).toBeFocused();
});

test('대상 없음 지시와 빈 데이터 시나리오', async ({ page }) => {
  await open(page);
  await expect(agents(page)).toHaveCount(4);
  await page.locator('[data-sample=nomatch]').click();
  await page.getByRole('button', { name: '보내기' }).click();
  await expect(turns(page).first()).toHaveAttribute('data-status', 'no-match');
  await expect(page.getByText('맞는 프로젝트를 찾지 못했습니다. 다른 말로 지시해 보세요.')).toBeVisible();
  await expect(page.getByRole('button', { name: '승인하고 실행' })).toHaveCount(0);

  await open(page, 'seed=42&scenario=empty');
  await expect(page.getByText('빈 데이터 시나리오: 라우팅할 프로젝트가 없습니다.')).toBeVisible();
  await expect(page.getByText('아직 세션이 없습니다.')).toBeVisible();
  await send(page, SCHEDULE);
  await expect(turns(page).first()).toHaveAttribute('data-status', 'no-match');
});

test('오류 시나리오: 첫 조회 실패 → 다시 시도, 단계 재시도, 실패한 실행은 다시 실행으로 회복', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, 'seed=42&scenario=error');
  await expect(page.getByRole('alert').first()).toBeVisible();
  await recover(page, agents(page).first());
  // 키트 라우터의 20% 무작위 타임아웃이 섞이므로 턴이 생길 때까지 보낸다(요청 순서에 따라 결과가 달라 정확한 횟수는 보지 않는다).
  await expect(async () => {
    if ((await turns(page).count()) === 0) await send(page, SCHEDULE);
    await expect(turns(page)).toHaveCount(1, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const turn = turns(page).first();
  // 승인·실행(실패하면 다시 실행)을 완료될 때까지 반복한다. 실패한 실행에는 다시 실행 버튼이 있어야 한다.
  await expect(async () => {
    const approve = turn.getByRole('button', { name: '승인하고 실행' });
    const rerun = turn.getByRole('button', { name: /^(실행|다시 실행)$/ });
    if (await approve.isVisible()) await approve.click();
    else if (await rerun.isVisible()) await rerun.click();
    await expect(turn).toHaveAttribute('data-status', 'done', { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
  // 모든 실행에서 두 번째 단계의 1차 시도가 실패하므로(A6) 완료된 실행에도 재시도 흔적이 있다.
  await expect(turn.locator('[data-testid=ao-step][data-step-id=step-2]')).toContainText('시도 2회');

  // 같은 세션에 이어 지시: 짝수 번째 실행은 QA 가 실패하도록 되어 있어 대개 실패한 실행이 보인다.
  // 무작위 타임아웃 때문에 결과가 요청 순서에 달려 있으므로 "실패(이유·다시 실행 버튼 있음) 또는 완료"만 단언한다.
  await expect(async () => {
    if ((await turns(page).count()) < 2) await send(page, '이어서 부탁해');
    await expect(turns(page)).toHaveCount(2, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const second = turns(page).nth(1);
  await expect(async () => {
    const approve = second.getByRole('button', { name: '승인하고 실행' });
    const start = second.getByRole('button', { name: '실행', exact: true });
    // 마무리 요청까지 타임아웃이면 실행이 running 으로 남고 다시 실행 버튼이 보인다(끊긴 실행 복구).
    const resume = second.getByRole('button', { name: '다시 실행' });
    if (await approve.isVisible()) await approve.click();
    else if (await start.isVisible()) await start.click();
    else if ((await second.getAttribute('data-status')) === 'running' && (await resume.isVisible())) await resume.click();
    await expect(second).toHaveAttribute('data-status', /^(failed|done)$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
  if ((await second.getAttribute('data-status')) === 'failed') {
    // 실패한 단계에는 이유가 보이고(타임아웃만으로 실패해도), 다시 실행할 수 있다.
    await expect(second.locator('[data-testid=ao-step][data-status=failed] .ao-error').first()).toBeVisible();
    await expect(second.getByRole('button', { name: '다시 실행' })).toBeVisible();
    await expect(page.locator('[data-testid=ao-agent][data-status=error]')).toHaveCount(1);
  }
});

test('URL 시드·툴바 시드 변경·새로고침 유지·초기화', async ({ page }) => {
  const banner = page.locator('.banner-synthetic');
  await open(page, 'seed=7');
  await expect(banner).toContainText('seed 7');
  await expect(agents(page)).toHaveCount(4);
  const roster7 = await page.locator('.ao-roster').innerText();
  await send(page, SCHEDULE);
  await expect(turns(page)).toHaveCount(1);
  await page.reload();
  await expect(agents(page)).toHaveCount(4);
  expect(await page.locator('.ao-roster').innerText()).toBe(roster7);
  await expect(page.getByTestId('ao-session')).toHaveCount(1);
  // 시드 입력은 Enter·blur 때 반영된다.
  await page.getByLabel('시드').fill('9');
  await page.getByLabel('시드').press('Enter');
  await expect(banner).toContainText('seed 9');
  await expect(page).toHaveURL(/seed=9/);
  await expect(page.getByText('아직 세션이 없습니다.')).toBeVisible();
  await page.getByRole('button', { name: '초기화' }).click();
  await expect(banner).toContainText('seed 42');
  await expect(page).not.toHaveURL(/seed=/);
});

test('움직임 줄이기 설정이면 작업 중 애니메이션을 끈다', async ({ page }) => {
  await open(page);
  await expect(agents(page)).toHaveCount(4);
  const animationName = () =>
    page.evaluate(() => {
      const g = document.querySelector('g.ao-agent');
      g?.setAttribute('data-status', 'working');
      const sprite = g?.querySelector('.ao-sprite');
      return sprite ? getComputedStyle(sprite).animationName : 'missing';
    });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await animationName()).toBe('ao-bob');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await animationName()).toBe('none');
});

test('모바일 375px: 사무실·계획·계획 수정 대화상자·타임라인에서 가로 넘침 없음', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '모바일 전용');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await open(page);
  await expect(agents(page)).toHaveCount(4);
  expect(await overflow(), 'office').toBeLessThanOrEqual(0);
  await send(page, SCHEDULE);
  const turn = turns(page).first();
  await expect(turn).toHaveAttribute('data-status', 'planned');
  expect(await overflow(), 'plan').toBeLessThanOrEqual(0);
  await turn.getByRole('button', { name: '계획 수정' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await overflow(), 'dialog').toBeLessThanOrEqual(0);
  await page.getByRole('dialog').getByRole('button', { name: '취소' }).click();
  await turn.getByRole('button', { name: '승인하고 실행' }).click();
  await expect(turn).toHaveAttribute('data-status', 'done', { timeout: 20_000 });
  expect(await overflow(), 'timeline').toBeLessThanOrEqual(0);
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

  // IndexedDB 에 세션·실행 이력이 쌓인 뒤 검사하려고 먼저 조작한다.
  await open(page);
  await expect(agents(page)).toHaveCount(4);
  await page.locator('[data-sample=schedule]').click();
  await page.getByRole('button', { name: '보내기' }).click();
  const first = turns(page).first();
  await first.getByRole('button', { name: '승인하고 실행' }).click();
  await expect(first).toHaveAttribute('data-status', 'done', { timeout: 20_000 });
  await send(page, '이어서 부탁해');
  await expect(turns(page)).toHaveCount(2);
  await turns(page).nth(1).getByRole('button', { name: '반려' }).click();
  await expect(turns(page).nth(1)).toHaveAttribute('data-status', 'rejected');
  await page.getByRole('button', { name: '데이터 추가' }).click();
  await expect(page.getByTestId('ao-session')).toHaveCount(2);

  const findings: string[] = [];
  for (const lang of ['ko', 'en'] as const) {
    if (lang === 'en') await page.getByRole('button', { name: '영어로 보기' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    findings.push(...(await scanPage(page, `${lang} ${DEMO}`, denylist!, rules)));
  }
  expect(findings).toEqual([]);
  expect(external).toEqual([]);
});
