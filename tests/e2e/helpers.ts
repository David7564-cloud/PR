import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import type { Denylist } from '@security/scanner/denylist';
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
 * 현재 페이지의 화면 글자·텍스트 노드·DOM·localStorage·IndexedDB 를 덤프해 금칙어·민감 패턴을 검사한다.
 * 결과 형식: `${label} [rule] masked`.
 */
export async function scanPage(page: Page, label: string, denylist: Denylist, rules: Rule[]): Promise<string[]> {
  const dumps = await page.evaluate(async ({ko,en,scopes}) => {
    const ls = Object.keys(localStorage)
      .map((k) => `${k}=${localStorage.getItem(k)}`)
      .join('\n');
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
      return [document.body.innerText,nodes.join('\n'),document.documentElement.outerHTML,ls,parts.join('\n')].join('\n');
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
      return {original,scoped:capture()};
    } finally {
      for(const item of saved) item.node.data=item.value;
    }
  },{ko:approvedCareerFields('ko'),en:approvedCareerFields('en'),scopes:careerFieldScopes});
  // Generic secret, contact, URL, internal host and color checks always use the original DOM.
  // Only term/exact checks use scoped career text. Storage is never altered.
  const original=scanText(dumps.original,label,{...emptyTerms(denylist.source),colors:denylist.colors},rules);
  const scoped=scanText(dumps.scoped,label,{...denylist,colors:[]},[]);
  return [...original,...scoped].map(f=>`${label} [${f.ruleId}] ${f.masked}`);
}
