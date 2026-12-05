import { expect, test } from '@playwright/test';
import { hashUrl, trackErrors } from './helpers';

const MENU: [string, string][] = [
  ['Home', '사업을 이해하고, AI로 업무를 개선합니다.'],
  ['Career', 'Career'],
  ['Projects', 'Projects'],
  ['Business Impact', 'Business Impact'],
  ['AI & Technology', 'AI & Technology'],
  ['About', 'About & Contact'],
];

test('주 메뉴 6개로 각 페이지에 간다', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '데스크톱 메뉴');
  const errors = trackErrors(page);
  await page.goto(hashUrl('/'));
  const nav = page.getByRole('navigation', { name: '주 메뉴' });
  await expect(nav.getByRole('link')).toHaveCount(6);
  for (const [link, h1] of MENU) {
    await nav.getByRole('link', { name: link, exact: true }).click();
    await expect(page.locator('h1')).toHaveText(h1);
    if (link === 'Home') await expect(page.locator('h1')).toHaveJSProperty('textContent', '사업을 이해하고,\nAI로 업무를 개선합니다.');
  }
  expect(errors).toEqual([]);
});

for (const [from, to] of [
  ['/ai-automation', '/ai-technology/automation'],
  ['/skills', '/ai-technology/skills'],
  ['/architecture', '/ai-technology/architecture'],
] as const) {
  test(`옛 주소 ${from} → ${to}, 뒤로 가기는 이전 페이지`, async ({ page }) => {
    await page.goto(hashUrl('/about'));
    await expect(page.locator('h1')).toHaveText('About & Contact');
    await page.evaluate((h) => {
      location.hash = h;
    }, `#${from}`);
    await expect(page).toHaveURL(new RegExp(`#${to.replace(/\//g, '\\/')}$`));
    await page.goBack();
    await expect(page.locator('h1')).toHaveText('About & Contact');
  });
}

test('AI & Technology 탭은 방향키로 이동하고 주소가 바뀐다', async ({ page }) => {
  await page.goto(hashUrl('/ai-technology/automation'));
  await page.getByRole('tab', { name: 'AI Automation' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#\/ai-technology\/agent-workflow$/);
  await expect(page.getByRole('tab', { name: 'Agent Workflow' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page).toHaveURL(/#\/ai-technology\/governance$/);
  await expect(page.getByRole('tab', { name: 'Security & Governance' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab')).toHaveCount(6);
});

test('상세 목차로 섹션 이동, 브레드크럼으로 Projects 복귀', async ({ page }) => {
  await page.goto(hashUrl('/projects/agent-office'));
  const toc = page.getByRole('navigation', { name: '목차' });
  const toggle = toc.getByRole('button', { name: '목차' });
  if (await toggle.isVisible()) await toggle.click();
  await toc.getByRole('button', { name: 'Key Decisions' }).click();
  await expect(page.locator('#decisions-h')).toBeInViewport();
  await page.getByRole('navigation', { name: '현재 위치' }).getByRole('link', { name: 'Projects' }).click();
  await expect(page.locator('h1')).toHaveText('Projects');
});

test('Career 타임라인 3구간', async ({ page }) => {
  await page.goto(hashUrl('/career'));
  await expect(page.getByTestId('career-timeline').getByRole('listitem')).toHaveCount(5);
});

test('대표 화면은 실제 캡처 파일만 쓴다', async ({ page }) => {
  await page.goto(hashUrl('/projects'));
  const img = page.locator('[data-testid=project-card][data-id=agent-office] img');
  await expect(img).toHaveCount(1);
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  await expect(page.locator('[data-testid=project-card][data-id=design-review-skill] img')).toHaveCount(0);
});

const WIDTHS = [360, 390, 768, 1280, 1440, 1920];
const KEY_ROUTES = ['/', '/career', '/projects', '/projects/agent-office', '/impact', '/ai-technology/automation', '/about'];

test('주요 화면 6개 폭에서 가로 스크롤 없음', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', '데스크톱 프로젝트에서 폭을 바꿔 확인');
  test.setTimeout(120_000);
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 900 });
    for (const r of KEY_ROUTES) {
      await page.goto(hashUrl(r));
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${w}px ${r}`).toBeLessThanOrEqual(0);
    }
  }
});
