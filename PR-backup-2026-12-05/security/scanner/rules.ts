export type RuleCategory = 'secret' | 'contact' | 'infra' | 'business-id';

export interface Rule {
  id: string;
  category: RuleCategory;
  /** 반드시 g 플래그 */
  pattern: RegExp;
  /** file: 저장소 기준 경로(또는 `<git-log>` 같은 가상 이름). 파일 한정 허용 목록에 쓴다. */
  allow?: (match: string, file: string) => boolean;
  /** 'source' 는 일반 파일에만, 'bundle' 은 번들 코드(dist 검사·*.min.js)에만 적용. 없으면 모두 */
  mode?: 'source' | 'bundle';
}

/** dist 검사(bundle=true)이거나 *.min.js 면 번들 코드로 본다. */
export function isBundleFile(file: string, bundle = false): boolean {
  return bundle || file.toLowerCase().endsWith('.min.js');
}

/**
 * 번들 코드에 적용하는 공통 규칙. minifier 가 만든 식별자(예: 두 글자 변수 뒤 속성 연쇄)와
 * 서드파티 정규식 문자열이 업무 식별자·경로 규칙에 구조적으로 오탐하므로, 번들에는
 * 시크릿·연락처 분류와 URL·IPv4 규칙(+ bundle 전용 변형)만 쓴다. 우리 소스는 전체 규칙으로 검사하고,
 * 화면에 렌더된 텍스트는 E2E 에서 따로 검사한다. 금칙어 검사는 규칙과 별개로 항상 적용된다.
 */
const BUNDLE_CATEGORIES: ReadonlySet<RuleCategory> = new Set(['secret', 'contact']);
const BUNDLE_RULE_IDS: ReadonlySet<string> = new Set(['infra-url', 'infra-ipv4']);

/** 파일·모드에 맞는 규칙만 고른다. */
export function rulesFor(rules: Rule[], file: string, bundle = false): Rule[] {
  if (!isBundleFile(file, bundle)) return rules.filter((r) => r.mode !== 'bundle');
  return rules.filter((r) => r.mode === 'bundle' || (!r.mode && (BUNDLE_CATEGORIES.has(r.category) || BUNDLE_RULE_IDS.has(r.id))));
}

export interface Allowlists {
  /** `host` 는 전역 허용, `<file-path>:<host>` 는 그 파일에서만, `<dir>/:<host>` 는 그 폴더 아래 모든 파일에서 허용 */
  urlHosts: string[];
  /** 정확히 이 URL 하나만 모든 파일에서 허용한다(끝의 `/` 하나는 무시). 같은 호스트의 다른 URL 은 허용하지 않는다. */
  exactUrls?: string[];
  /** 티켓 키로 보지 않을 대문자 접두어. 기본은 없음(모두 검사) */
  ticketPrefixes?: string[];
}

const EXAMPLE_DOMAIN = /(^|\.)example\.(com|org|net)$/i;
const EXAMPLE_PACKAGE = /^[a-z]+\.example\./i;
const ALLOWED_EMAILS = new Set(['noreply@anthropic.com']);
/** GitHub 이 커밋 작성자용으로 주는 no-reply 주소(`<숫자>+<이름>` 또는 `<이름>`). 실제 연락처가 아니다. */
export const GITHUB_NOREPLY_EMAIL = /^(?:\d+\+)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?@users\.noreply\.github\.com$/i;
const DOC_IPS = [/^127\./, /^0\.0\.0\.0$/, /^192\.0\.2\./, /^198\.51\.100\./, /^203\.0\.113\./];

export function createRules(allow: Allowlists): Rule[] {
  const globalHosts: string[] = [];
  const fileHosts = new Map<string, string[]>();
  const dirHosts = new Map<string, string[]>();
  for (const entry of allow.urlHosts) {
    const cut = entry.lastIndexOf(':');
    if (cut > 0 && /^\d+$/.test(entry.slice(cut + 1))) {
      // host:port — 포트는 무시(URL.hostname 에 포트가 없음)하고 전역 호스트로 본다
      globalHosts.push(entry.slice(0, cut));
    } else if (cut > 0) {
      const file = entry.slice(0, cut);
      // `/` 로 끝나면 폴더 접두어(그 아래 모든 파일), 아니면 정확히 그 파일
      const target = file.endsWith('/') ? dirHosts : fileHosts;
      target.set(file, [...(target.get(file) ?? []), entry.slice(cut + 1)]);
    } else {
      globalHosts.push(entry);
    }
  }
  const matchHost = (host: string, list: string[]) => list.some((h) => host === h || host.endsWith(`.${h}`));
  const dirAllowed = (host: string, file: string) =>
    [...dirHosts].some(([prefix, hosts]) => file.startsWith(prefix) && matchHost(host, hosts));
  const hostAllowed = (host: string, file: string) =>
    host === 'localhost' ||
    host === '127.0.0.1' ||
    EXAMPLE_DOMAIN.test(host) ||
    matchHost(host, globalHosts) ||
    matchHost(host, fileHosts.get(file) ?? []) ||
    dirAllowed(host, file);
  const stripSlash = (u: string) => (u.endsWith('/') ? u.slice(0, -1) : u);
  const exactUrls = new Set((allow.exactUrls ?? []).map(stripSlash));
  const ticketPrefixes = new Set(allow.ticketPrefixes ?? []);

  return [
    { id: 'secret-aws-key', category: 'secret', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
    {
      id: 'secret-provider-token',
      category: 'secret',
      pattern:
        /\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,}|xox[abp]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+|ATATT[A-Za-z0-9_\-=]{20,})/g,
    },
    { id: 'secret-bearer', category: 'secret', pattern: /\bBearer\s+[A-Za-z0-9\-._~+/]{20,}=*/g },
    { id: 'secret-private-key', category: 'secret', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
    {
      id: 'secret-assignment',
      category: 'secret',
      // 키 이름 뒤 따옴표(JSON 키)도 허용
      pattern: /[A-Za-z0-9_]*(?:api[_-]?key|secret|token|password|passwd|pwd)[A-Za-z0-9_]*['"]?\s*[:=]\s*['"][^'"\s]{8,}['"]/gi,
    },
    {
      id: 'secret-env',
      category: 'secret',
      pattern: /^\s*[A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD)[A-Z0-9_]*\s*=\s*\S{8,}/gm,
    },
    {
      id: 'contact-email',
      category: 'contact',
      pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
      allow: (m) => ALLOWED_EMAILS.has(m.toLowerCase()) || EXAMPLE_DOMAIN.test(m.split('@')[1] ?? '') || GITHUB_NOREPLY_EMAIL.test(m),
    },
    { id: 'contact-phone-kr', category: 'contact', pattern: /(?:\+82[-.\s]?|\b0)\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}\b/g },
    { id: 'contact-rrn', category: 'contact', pattern: /\b\d{6}-[1-4]\d{6}\b/g },
    {
      id: 'infra-ipv4',
      category: 'infra',
      pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g,
      allow: (m) => DOC_IPS.some((re) => re.test(m)),
    },
    {
      id: 'infra-url',
      category: 'infra',
      pattern: /\b(?:https?|wss?|ftp):\/\/[^\s'"<>()\]`]+/gi,
      allow: (m, file) => {
        if (exactUrls.has(stripSlash(m))) return true;
        try {
          const url = new URL(m);
          // 사용자 정보(계정·토큰)가 든 URL 은 어떤 호스트여도 허용하지 않는다
          if (url.username || url.password) return false;
          return hostAllowed(url.hostname, file);
        } catch {
          return false;
        }
      },
    },
    {
      id: 'infra-internal-host',
      category: 'infra',
      mode: 'source',
      // 일반 파일: 엄격. 문서·코드 확장자가 붙은 파일명(예: 대응표 *.local.md)만 제외
      pattern: /\b[a-z0-9-]+\.(?:local|internal|corp|lan|intra)\b(?!\.(?:md|txt|json|ya?ml|ts|tsx|js|css|html)\b)/gi,
    },
    {
      id: 'infra-internal-host',
      category: 'infra',
      mode: 'bundle',
      // 번들 코드 전용: 서드파티 minified 코드의 JS 속성 접근 문맥도 제외
      // (예: `a.b.internal`, `x.internal)`, `x.internal=`, `x.internal&&`). URL 안의 호스트는 infra-url 이 잡는다.
      pattern:
        /(?<![\w$]\.)\b[a-z0-9-]+\.(?:local|internal|corp|lan|intra)\b(?!\.(?:md|txt|json|ya?ml|ts|tsx|js|css|html)\b)(?!\s*(?:[=!]=?|&&|\|\||[);,?(\[]))/gi,
    },
    { id: 'infra-env-host', category: 'infra', pattern: /\b(?:dev|stg|stage|prd|prod)\d{2,}\b/gi },
    { id: 'infra-windows-path', category: 'infra', pattern: /\b[A-Za-z]:[\\/](?=[^\s'"`<>|])/g },
    { id: 'infra-unc-path', category: 'infra', pattern: /\\\\[A-Za-z0-9._$-]+\\[^\s'"`<>|]+/g },
    { id: 'infra-user-home', category: 'infra', pattern: /[\\/](?:Users|home)[\\/][^\\/\s'"`]+/gi },
    { id: 'infra-project-dir', category: 'infra', pattern: /\b[A-Za-z]--Users-/gi },
    {
      id: 'business-package-id',
      category: 'business-id',
      pattern: /\b(?:com|kr|net|io|co|org|jp|cn|tw|vn)\.[a-z0-9_]+\.[a-z0-9_.]+\b/gi,
      allow: (m) => EXAMPLE_PACKAGE.test(m),
    },
    {
      id: 'business-ticket-key',
      category: 'business-id',
      pattern: /\b[A-Z][A-Z0-9]{1,9}-\d{3,}\b/g,
      allow: (m) => ticketPrefixes.has(m.split('-')[0]),
    },
    { id: 'business-wiki-page', category: 'business-id', pattern: /pageId=\d+|\/pages\/\d{6,}/gi },
  ];
}
