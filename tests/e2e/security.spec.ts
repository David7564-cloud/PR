import { expect, test, type Page } from '@playwright/test';
import { loadDenylist } from '@security/scanner/denylist';
import { createRules } from '@security/scanner/rules';
import { parseCsp } from '@security/scanner/scan';
import { CSP } from '../../vite.config';
import { hashUrl, ROUTES, scanPage } from './helpers';

test('CSP 메타 태그가 있다', async ({ page }) => {
  await page.goto(hashUrl('/'));
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toBe(CSP);
  const policy = parseCsp(csp ?? '');
  expect(policy.get('default-src')).toEqual(["'self'"]);
  expect(policy.get('connect-src')).toEqual(["'self'"]);
});

test('외부 네트워크 요청 0건', async ({ page, baseURL }) => {
  const external: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
  });
  for (const r of ROUTES) {
    await page.goto(hashUrl(r));
    await page.waitForLoadState('networkidle');
  }
  expect(external).toEqual([]);
});

test('화면·DOM·스토리지에 금칙어·민감 패턴 없음', async ({ page }) => {
  test.setTimeout(180_000); // 두 언어 × 전체 라우트를 순회한다.
  const denylist = loadDenylist();
  expect(denylist, '금칙어 목록이 없습니다 (security/README.md 참조)').not.toBeNull();
  const rules = createRules({ urlHosts: [] });
  const findings: string[] = [];
  // 스토리지에 실제 값이 들어간 상태를 검사하려고 테마를 바꾼 뒤 시작한다(dp:theme·dp:lang 저장).
  await page.goto(hashUrl('/'));
  await page.getByTestId('theme-toggle').click();
  expect(await page.evaluate(() => localStorage.getItem('dp:theme'))).not.toBeNull();
  for (const lang of ['ko', 'en'] as const) {
    if (lang === 'en') {
      await page.goto(hashUrl('/'));
      await page.getByRole('button', { name: '영어로 보기' }).click();
    }
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    for (const r of ROUTES) {
      findings.push(...(await scanRoute(page, r, lang, denylist!, rules)));
    }
  }
  expect(findings).toEqual([]);
});

async function scanRoute(
  page: Page,
  r: string,
  lang: string,
  denylist: NonNullable<ReturnType<typeof loadDenylist>>,
  rules: ReturnType<typeof createRules>,
): Promise<string[]> {
  await page.goto(hashUrl(r));
  await page.waitForLoadState('networkidle');
  // 화면 글자·텍스트 노드·DOM·localStorage·IndexedDB 를 함께 검사한다(helpers.scanPage).
  return scanPage(page, `${lang} ${r}`, denylist, rules);
}
