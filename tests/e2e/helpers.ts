import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { normalizeText, type Denylist } from '@security/scanner/denylist';
import { readUrlAllowlist } from '@security/scanner/allowlist';
import { createRules, type Rule } from '@security/scanner/rules';
import { scanText } from '@security/scanner/scan';
import { approvedCareerFields, careerFieldScopes, emptyTerms } from '@security/scanner/public-career';
import type { RegistryFile } from '@shared/registry/aggregate';

export const ROUTES = [
  '/', '/career', '/projects', '/projects/fixture-alpha', '/projects/fixture-beta', '/projects/launch-calendar', '/projects/agent-office', '/projects/revenue-analytics', '/projects/demos', '/demo', '/demo/fixture-alpha',
  '/demo/launch-calendar', '/demo/agent-office', '/demo/revenue-analytics', '/impact', '/ai-automation', '/skills', '/architecture', '/ai-technology/automation', '/ai-technology/skills', '/ai-technology/architecture', '/ai-technology/quality', '/ai-technology/agent-workflow', '/ai-technology/governance', '/case-studies', '/about', '/projects/market-watch', '/demo/market-watch', '/projects/partner-outreach', '/demo/partner-outreach', '/projects/partner-landing', '/demo/partner-landing',
  '/projects/design-review-skill', '/projects/candidate-grading-design', '/no-such-page',
];

/**
 * E2E 화면 검사용 규칙. 호스트 허용은 비워 엄격하게 두고, 저장소 허용 목록의 정확한 URL(`url ` 줄)만 쓴다.
 */
export function createPageRules(): Rule[] {
  return createRules({ urlHosts: [], exactUrls: readUrlAllowlist('security/url-allowlist.txt').exactUrls });
}

export const hashUrl = (path: string) => `/#${path}`;

export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}

/** build:e2e 가 만든 레지스트리. webServer 빌드가 끝난 뒤(테스트 본문 안)에서만 부른다. */
export function readRegistry(): RegistryFile {
  return JSON.parse(readFileSync('apps/portfolio/src/generated/registry.json', 'utf8')) as RegistryFile;
}

/**
 * 이미 검사한 IndexedDB 전체 덤프(모든 DB·store 를 검사 순서대로 이은 문자열)의 SHA-256 해시.
 * 한 테스트 안에서만 만들어 쓰고(같은 금칙어·규칙으로 검사할 때), 테스트끼리 나누지 않는다.
 * 캐시 키에 label 이 없다: 저장소 내용이 같으면 label 과 무관하게 검사 결과가 같다는 전제다.
 * 규칙 중 label(파일 이름 자리)에 따라 달라질 수 있는 것은 `infra-url` 의 파일별 호스트 허용(allow)과 `*.min.js` 번들 판정인데,
 * E2E 규칙(createPageRules)은 urlHosts 가 비어 있고 E2E label 은 `.min.js` 로 끝나지 않아 영향이 없다.
 */
export type StorageScanCache = Set<string>;
export const createStorageScanCache = (): StorageScanCache => new Set<string>();

/**
 * 캐시가 맞을 때도 화면 덤프 뒤에 이어 다시 검사하는 저장소 덤프 앞부분의 최소 길이(날 문자 수, 화면 끝과 저장소 시작에 걸친 금칙어용).
 * 실제 길이는 금칙어 최대 정규화 길이에 맞춰 이보다 늘어날 수 있다(scanPage 참조).
 */
export const STORAGE_PREFIX_CHARS = 512;

/**
 * 현재 페이지의 화면 글자·텍스트 노드·DOM·localStorage·IndexedDB 를 덤프해 금칙어·민감 패턴을 검사한다.
 * 화면 덤프와 IndexedDB 전체 덤프(모든 DB·store 레코드)를 한 덩어리로 이어 검사한다(경계에 걸친 금칙어도 잡도록).
 * 브라우저가 라우트마다 전체 덤프와 그 해시를 만들고, 해시가 seen 에 있으면(같은 테스트에서 이미 검사한 내용)
 * 저장소 본문은 Node 로 보내 다시 검사하지 않고 앞부분만 화면 덤프 뒤에 이어 검사한다.
 * 앞부분 길이는 날 문자 수가 아니라 정규화 결과로 정한다: findTerms 는 NFKC·소문자·문자/숫자 외 제거(normalizeText) 뒤 includes 로 찾으므로,
 * 화면 끝과 저장소 시작에 걸친 용어를 원래 방식과 똑같이 잡으려면 정규화한 앞부분이 정규화한 저장소 전체의 첫 (가장 긴 용어 길이 - 1)자를 담아야 한다.
 * 빈 store("[]")·구두점·공백 엔티티처럼 정규화하면 사라지는 글자가 앞에 길게 오면 날 문자 512자로는 모자라기 때문이다.
 * 그래서 최소 STORAGE_PREFIX_CHARS 자에서 시작해 그 조건을 채울 때까지 두 배씩 늘리고, 저장소 전체보다 길어지면 전체를 쓴다.
 * 용어 자체는 브라우저로 넘기지 않고 가장 긴 정규화 길이(숫자 하나)만 넘긴다. 용어가 없으면 STORAGE_PREFIX_CHARS 자.
 * exact 구문은 저장소 덤프가 항상 JSON 배열 기호 "[" 로 시작해(구분자가 아님) 화면과 저장소 경계에 걸칠 수 없다.
 * crypto.subtle 이 없거나 seen 을 넘기지 않으면 매번 전부 검사한다.
 * 결과 형식: `${label} [rule] masked`.
 */
export async function scanPage(page: Page, label: string, denylist: Denylist, rules: Rule[], seen: StorageScanCache = createStorageScanCache()): Promise<string[]> {
  const maxTermLen = denylist.terms.reduce((max, t) => Math.max(max, normalizeText(t).length), 0);
  const dumps = await page.evaluate(async ({ko,en,scopes,known,prefixChars,maxTermLen}) => {
    const ls = Object.keys(localStorage)
      .map((k) => `${k}=${localStorage.getItem(k)}`)
      .join('\n');
    // 해시를 낼 수 없는 환경(crypto.subtle 없음)이면 null 을 돌려 매번 전부 검사한다.
    const sha256 = async (s: string): Promise<string | null> => {
      if (!globalThis.crypto?.subtle) return null;
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    };
    const parts: string[] = [];
    const dbs = (await indexedDB.databases?.()) ?? [];
    for (const info of dbs) {
      if (!info.name) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(info.name!);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      for (const store of Array.from(db.objectStoreNames)) {
        const all = await new Promise<unknown[]>((resolve, reject) => {
          const q = db.transaction(store, 'readonly').objectStore(store).getAll();
          q.onsuccess = () => resolve(q.result);
          q.onerror = () => reject(q.error);
        });
        parts.push(JSON.stringify(all));
      }
      db.close();
    }
    // 해시 단위는 store 하나가 아니라, 예전과 같은 순서·구분자로 이은 저장소 전체 덤프 하나다.
    const fullStorage = parts.join('\n');
    const storageHash = await sha256(fullStorage);
    const cached = storageHash !== null && known.includes(storageHash);
    // security/scanner/denylist.ts 의 normalizeText 와 같은 규칙(공백 엔티티 제거 → NFKC → 소문자 → 문자·숫자 외 제거).
    const normalize = (s: string) =>
      s.replace(/&(?:nbsp|#160|#x0*a0);/gi, '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    // 캐시 적중 때 다시 검사할 앞부분: 정규화한 앞부분이 정규화한 전체의 첫 (maxTermLen - 1)자로 시작할 때까지 늘린다.
    const boundaryPrefix = () => {
      const need = maxTermLen - 1;
      let len = Math.min(prefixChars, fullStorage.length);
      if (need <= 0) return fullStorage.slice(0, len);
      const head = normalize(fullStorage).slice(0, need);
      while (len < fullStorage.length && !normalize(fullStorage.slice(0, len)).startsWith(head)) {
        len = Math.min(len * 2, fullStorage.length);
      }
      return fullStorage.slice(0, len);
    };
    const storageText = cached ? boundaryPrefix() : fullStorage;
    // innerText 는 화면에 보이는 대로(CSS 대문자 변환 포함)지만 닫힌 details·숨김 영역을 빼고,
    // 인접한 SVG 라벨 등을 이어 붙여 없는 패턴을 만들 수 있다. 텍스트 노드를 줄바꿈으로 나눠 함께 검사한다.
    const capture=()=>{
      const nodes: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.parentElement?.closest('script, style, noscript') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const value = n.textContent?.trim();
        if (value) nodes.push(value);
      }
      return [document.body.innerText,nodes.join('\n'),document.documentElement.outerHTML,ls].join('\n');
    };
    const original=capture();
    const route=(window.location.hash.slice(1).split('?')[0] || '/');
    const lang=document.documentElement.lang;
    const approved=lang==='ko'?ko:lang==='en'?en:null;
    const saved:{node:Text;value:string}[]=[];
    try{
      if(approved) for(const scope of scopes[route]??[]){
        for(const element of document.querySelectorAll(scope.selector)){
          const key=element.getAttribute('data-public-career-field')??'';
          if(scope.kind==='summary'?key!=='summary':!key.startsWith(scope.kind+':')) continue;
          const allowed=approved[key];
          const child=element.firstChild;
          // Only the exact, reviewed text node is eligible; attributes and extra children fail closed.
          if(!allowed || element.attributes.length!==1 || element.childNodes.length!==1 || !child || child.nodeType!==Node.TEXT_NODE || child.textContent!==allowed.value) continue;
          const node=child as Text;
          if(allowed.value===allowed.redacted) continue;
          saved.push({node,value:node.data});
          node.data=allowed.redacted;
        }
      }
      return {original,scoped:capture(),storageText,storageHash,cached};
    } finally {
      for(const item of saved) item.node.data=item.value;
    }
  },{ko:approvedCareerFields('ko'),en:approvedCareerFields('en'),scopes:careerFieldScopes,known:[...seen],prefixChars:STORAGE_PREFIX_CHARS,maxTermLen});
  // Generic secret, contact, URL, internal host and color checks always use the original DOM.
  // Only term/exact checks use scoped career text. Storage is never altered.
  // 저장소 덤프는 브라우저에서 한 번만 받아, 두 화면 덤프 뒤에 각각 줄바꿈 하나로 잇는다(브라우저에서 이어 붙이던 것과 같은 글자).
  const withStorage=(screen:string)=>[screen,dumps.storageText].join('\n');
  const original=scanText(withStorage(dumps.original),label,{...emptyTerms(denylist.source),colors:denylist.colors},rules);
  const scoped=scanText(withStorage(dumps.scoped),label,{...denylist,colors:[]},[]);
  // 저장소 전체를 화면 덤프와 함께 검사했으면(검사가 끝난 뒤에만) 그 해시를 seen 에 남긴다.
  if(!dumps.cached && dumps.storageHash!==null) seen.add(dumps.storageHash);
  return [...original,...scoped].map(f=>`${label} [${f.ruleId}] ${f.masked}`);
}
