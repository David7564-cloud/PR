import { expect, test, type Page } from '@playwright/test';
import { loadDenylist, parseDenylist } from '@security/scanner/denylist';
import type { Rule } from '@security/scanner/rules';
import { parseCsp } from '@security/scanner/scan';
import { CSP } from '../../vite.config';
import { createPageRules, createStorageScanCache, hashUrl, ROUTES, scanPage, STORAGE_PREFIX_CHARS, type StorageScanCache } from './helpers';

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
  const rules = createPageRules();
  const findings: string[] = [];
  // 이 테스트 안에서만 쓰는 IndexedDB 검사 캐시: 내용이 같은 store 는 라우트마다 다시 읽지 않는다.
  const seen = createStorageScanCache();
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
      findings.push(...(await scanRoute(page, r, lang, denylist!, rules, seen)));
    }
  }
  expect(findings).toEqual([]);
});

async function scanRoute(
  page: Page,
  r: string,
  lang: string,
  denylist: NonNullable<ReturnType<typeof loadDenylist>>,
  rules: Rule[],
  seen: StorageScanCache,
): Promise<string[]> {
  await page.goto(hashUrl(r));
  await page.waitForLoadState('networkidle');
  // 화면 글자·텍스트 노드·DOM·localStorage·IndexedDB 를 함께 검사한다(helpers.scanPage).
  return scanPage(page, `${lang} ${r}`, denylist, rules, seen);
}

test('IndexedDB 검사: 금칙어가 든 레코드를 잡고, 같은 내용은 다시 검사하지 않으며, 바뀐 내용은 다시 잡는다', async ({ page }) => {
  const list = parseDenylist('zq-blocked-term', 'synthetic test terms');
  const rules = createPageRules();
  await page.goto(hashUrl('/'));
  const put = (value: string) =>
    page.evaluate(
      (v) =>
        new Promise<void>((resolve, reject) => {
          const req = indexedDB.open('scan-check', 1);
          req.onupgradeneeded = () => req.result.createObjectStore('items');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const tx = req.result.transaction('items', 'readwrite');
            tx.objectStore('items').put({ note: v }, 'k1');
            tx.oncomplete = () => {
              req.result.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
        }),
      value,
    );
  const hit = (out: string[]) => out.some((x) => x.includes('[denylist-term]'));
  // 캐시가 맞을 때도 저장소 앞부분(STORAGE_PREFIX_CHARS 자)은 화면 덤프와 함께 다시 검사하므로, 금칙어를 그 뒤에 둔다.
  const pad = 'x'.repeat(STORAGE_PREFIX_CHARS) + ' ';
  // 캐시 없이: 매번 모두 검사한다.
  await put(pad + 'zq-blocked-term');
  expect(hit(await scanPage(page, 'idb', list, rules))).toBe(true);
  expect(hit(await scanPage(page, 'idb', list, rules))).toBe(true);
  // 캐시를 쓰면: 처음엔 잡고, 같은 내용은 다시 검사하지 않는다.
  const seen = createStorageScanCache();
  expect(hit(await scanPage(page, 'idb', list, rules, seen))).toBe(true);
  expect(hit(await scanPage(page, 'idb', list, rules, seen))).toBe(false);
  // 내용이 바뀌면 다시 읽어 다시 잡는다.
  await put(pad + 'changed zq-blocked-term');
  expect(hit(await scanPage(page, 'idb', list, rules, seen))).toBe(true);
  await page.evaluate(() => new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('scan-check');
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
  }));
});

/** 테스트 전용 DB 하나를 만들고 store 마다 문자열 값을 순서대로 넣는다(store 이름 순으로 덤프된다). */
async function seedStores(page: Page, name: string, stores: Record<string, string[]>): Promise<void> {
  await page.evaluate(
    ({ name, stores }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => {
          for (const store of Object.keys(stores)) req.result.createObjectStore(store);
        };
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction(Object.keys(stores), 'readwrite');
          for (const [store, values] of Object.entries(stores)) {
            values.forEach((v, i) => tx.objectStore(store).put(v, `k${i}`));
          }
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { name, stores },
  );
}

async function dropDb(page: Page, name: string): Promise<void> {
  await page.evaluate((n) => new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(n);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
  }), name);
}

const idbNames = (page: Page) => page.evaluate(async () => ((await indexedDB.databases?.()) ?? []).map((d) => d.name));
// 가상 금칙어의 정규화 형태가 서로 다른 첫 글자로 시작하므로, 가려진 값(첫 글자 + ***)으로 어느 용어가 잡혔는지 구분한다.
const termHit = (out: string[], first: string) => out.some((x) => x.includes('[denylist-term]') && x.endsWith(` ${first}***`));

test('IndexedDB 검사: 가상 exact 구문과 일반 규칙(이메일 형태) 값을 잡는다', async ({ page }) => {
  const list = parseDenylist('exact:zq phrase check', 'synthetic test terms');
  // 저장소 검사(저장소 소스)에 이메일 형태가 남지 않게 실행 중에 이어 붙인다.
  const email = ['zq.person', 'zq-mail.test'].join('@');
  await page.goto(hashUrl('/'));
  await seedStores(page, 'scan-rules', { items: ['before zq-phrase check after', email] });
  const out = await scanPage(page, 'idb', list, createPageRules(), createStorageScanCache());
  expect(out.some((x) => x.includes('[denylist-exact]'))).toBe(true);
  expect(out.some((x) => x.includes('[contact-email]'))).toBe(true);
  await dropDb(page, 'scan-rules');
});

test('IndexedDB 검사: 두 store 경계에 나뉘어 걸친 가상 용어를 잡는다', async ({ page }) => {
  const list = parseDenylist('zq-split-term', 'synthetic test terms');
  await page.goto(hashUrl('/'));
  // 앞 store(a) 끝 + 뒤 store(b) 시작. 어느 store 하나만으로는 용어가 되지 않는다.
  await seedStores(page, 'scan-split', { a: ['zq-split-'], b: ['term-tail'] });
  const seen = createStorageScanCache();
  expect(termHit(await scanPage(page, 'idb', list, createPageRules(), seen), 'z')).toBe(true);
  await dropDb(page, 'scan-split');
});

test('IndexedDB 검사: 화면 끝과 저장소 시작에 걸친 가상 용어를 캐시가 맞을 때도 잡는다', async ({ page }) => {
  const list = parseDenylist('zq-edge-term\nqv-deep-term', 'synthetic test terms');
  await page.goto(hashUrl('/'));
  // 화면 덤프의 끝은 localStorage 덤프다. 마지막 줄이 용어 앞부분으로 끝나게 한다.
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('zq-k', 'zq-edge-');
  });
  // 저장소 덤프는 용어 뒷부분으로 시작하고, 앞부분(STORAGE_PREFIX_CHARS 자) 뒤에 캐시 적중 여부를 가리는 다른 용어를 둔다.
  await seedStores(page, 'scan-edge', { a: ['term-start ' + 'x'.repeat(STORAGE_PREFIX_CHARS) + ' qv-deep-term'] });
  expect(await idbNames(page)).toEqual(['scan-edge']);
  const seen = createStorageScanCache();
  const first = await scanPage(page, 'idb', list, createPageRules(), seen);
  expect(termHit(first, 'z')).toBe(true);
  expect(termHit(first, 'q')).toBe(true);
  expect(seen.size).toBe(1);
  const again = await scanPage(page, 'idb', list, createPageRules(), seen);
  // 캐시 적중: 저장소 본문(뒤쪽 용어)은 다시 검사하지 않지만, 화면과 저장소 경계는 다시 검사한다.
  expect(termHit(again, 'q')).toBe(false);
  expect(termHit(again, 'z')).toBe(true);
  await page.evaluate(() => localStorage.clear());
  await dropDb(page, 'scan-edge');
});

test('IndexedDB 검사: crypto.subtle 이 없으면 매번 저장소 전체를 검사한다', async ({ page }) => {
  const list = parseDenylist('qv-deep-term', 'synthetic test terms');
  await page.goto(hashUrl('/'));
  await seedStores(page, 'scan-nohash', { a: ['x'.repeat(STORAGE_PREFIX_CHARS) + ' qv-deep-term'] });
  await page.evaluate(() => {
    Object.defineProperty(Crypto.prototype, 'subtle', { get: () => undefined, configurable: true });
  });
  expect(await page.evaluate(() => globalThis.crypto?.subtle === undefined)).toBe(true);
  const seen = createStorageScanCache();
  expect(termHit(await scanPage(page, 'idb', list, createPageRules(), seen), 'q')).toBe(true);
  expect(termHit(await scanPage(page, 'idb', list, createPageRules(), seen), 'q')).toBe(true);
  expect(seen.size).toBe(0);
  await dropDb(page, 'scan-nohash');
});

test('IndexedDB 검사: 저장소 앞부분에 문자·숫자가 적어도 화면과 저장소 경계의 가상 용어를 캐시가 맞을 때 잡는다', async ({ page }) => {
  const list = parseDenylist('zq-edge-term\nqv-deep-term', 'synthetic test terms');
  const deep = ' ' + 'x'.repeat(STORAGE_PREFIX_CHARS * 4) + ' qv-deep-term';
  // 경계 용어 뒷부분(term-start) 앞에 정규화하면 사라지는 글자가 STORAGE_PREFIX_CHARS 자보다 길게 온다.
  const cases: { name: string; stores: Record<string, string[]> }[] = [
    // 빈 store 200개(덤프 "[]" 200개) 뒤에 레코드가 온다.
    {
      name: 'empty-stores',
      stores: {
        ...Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`a${String(i).padStart(3, '0')}`, [] as string[]])),
        b: ['term-start' + deep],
      },
    },
    // 첫 값이 구두점 600자로 시작한다.
    { name: 'punctuation', stores: { a: ['.'.repeat(600) + 'term-start' + deep] } },
    // 첫 값이 공백 엔티티 100개(600자)로 시작한다. 정규화는 엔티티를 통째로 지우므로 엔티티 안 글자를 세면 안 된다.
    { name: 'space-entities', stores: { a: ['&nbsp;'.repeat(100) + 'term-start' + deep] } },
  ];
  await page.goto(hashUrl('/'));
  for (const c of cases) {
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('zq-k', 'zq-edge-');
    });
    await seedStores(page, `scan-${c.name}`, c.stores);
    expect(await idbNames(page)).toEqual([`scan-${c.name}`]);
    const seen = createStorageScanCache();
    const first = await scanPage(page, 'idb', list, createPageRules(), seen);
    expect(termHit(first, 'z'), `${c.name} first`).toBe(true);
    expect(termHit(first, 'q'), `${c.name} first deep`).toBe(true);
    expect(seen.size).toBe(1);
    const again = await scanPage(page, 'idb', list, createPageRules(), seen);
    // 캐시 적중(뒤쪽 용어는 다시 검사하지 않음)이어도 경계 용어는 원래 방식처럼 잡는다.
    expect(termHit(again, 'q'), `${c.name} cached deep`).toBe(false);
    expect(termHit(again, 'z'), `${c.name} cached edge`).toBe(true);
    await page.evaluate(() => localStorage.clear());
    await dropDb(page, `scan-${c.name}`);
  }
});
