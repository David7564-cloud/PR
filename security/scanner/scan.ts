import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { findColors, findExact, findTerms, type Denylist } from './denylist';
import { detectImage, jpegHasMetadata, pngMetadataChunks } from './image-meta';
import { rulesFor, type Rule } from './rules';
import { applyExemptions, type Exemption, type ExemptionLookup } from './exemptions';

export interface Finding {
  file: string;
  line: number;
  ruleId: string;
  category: string;
  masked: string;
}

/** 아예 들여다보지 않는 경로(설치물·빌드 산출물·VCS). scan-ignore 와 달리 금칙어 검사도 하지 않는다. */
export const DEFAULT_IGNORE = [
  'node_modules/',
  '.git/',
  '.superpowers/',
  'dist/',
  'dist-e2e/',
  'test-results/',
  'playwright-report/',
  'coverage/',
  // 브라우저 자동화 도구(Playwright MCP)가 작업 폴더에 남기는 로컬 산출물(콘솔 로그·내려받은 파일). git 에서도 제외.
  '.playwright-mcp/',
];

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** NUL 을 포함해도 건너뛰는 확장자(폰트·이미지). 이미지는 시그니처로 메타데이터 검사를 먼저 한다. */
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg']);
const SKIPPABLE_BINARY_EXT = new Set(['.png', '.jpg', '.jpeg', '.woff', '.woff2', '.ttf', '.otf', '.ico']);

export function maskValue(v: string): string {
  return v.length <= 1 ? '*' : `${v[0]}***`;
}

function meta(file: string, ruleId: string, category: string): Finding {
  return { file, line: 0, ruleId, category, masked: '-' };
}

/** bundle: 번들 코드(dist)로 보고 bundle 전용 규칙 변형을 쓴다. *.min.js 는 자동으로 번들 취급. */
export function scanText(text: string, file: string, denylist: Denylist, rules: Rule[], bundle = false): Finding[] {
  const out: Finding[] = [];
  const termsOnLines = new Set<string>();
  const exactOnLines = new Set<string>();
  const active = rulesFor(rules, file, bundle);
  text.split(/\r?\n/).forEach((line, i) => {
    for (const rule of active) {
      for (const m of line.matchAll(rule.pattern)) {
        if (rule.allow?.(m[0], file)) continue;
        out.push({ file, line: i + 1, ruleId: rule.id, category: rule.category, masked: maskValue(m[0]) });
      }
    }
    for (const term of findTerms(line, denylist)) {
      termsOnLines.add(term);
      out.push({ file, line: i + 1, ruleId: 'denylist-term', category: 'denylist', masked: maskValue(term) });
    }
    for (const phrase of findExact(line, denylist)) {
      exactOnLines.add(phrase);
      out.push({ file, line: i + 1, ruleId: 'denylist-exact', category: 'denylist', masked: maskValue(phrase) });
    }
    for (const color of findColors(line, denylist)) {
      out.push({ file, line: i + 1, ruleId: 'denylist-color', category: 'denylist', masked: maskValue(color) });
    }
  });
  // 줄바꿈으로 쪼개진 금칙어: 전체 텍스트로 다시 찾고, 줄 단위에서 못 찾은 것만 line 0 으로 보고
  for (const term of findTerms(text, denylist)) {
    if (!termsOnLines.has(term)) {
      out.push({ file, line: 0, ruleId: 'denylist-term', category: 'denylist', masked: maskValue(term) });
    }
  }
  for (const phrase of findExact(text, denylist)) {
    if (!exactOnLines.has(phrase)) {
      out.push({ file, line: 0, ruleId: 'denylist-exact', category: 'denylist', masked: maskValue(phrase) });
    }
  }
  return out;
}

function toPosix(p: string): string {
  return p.split(sep).join('/');
}

/** 접두어가 `/` 로 끝나면 디렉터리 접두어, 아니면 정확히 같은 경로만 일치한다. */
function matchesPath(rel: string, isDir: boolean, pattern: string): boolean {
  if (pattern.endsWith('/')) return (isDir ? `${rel}/` : rel).startsWith(pattern);
  return rel === pattern;
}

interface Entry {
  rel: string;
  kind: 'dir' | 'file' | 'symlink';
  size: number;
}

function walk(root: string, dir: string, exclude: string[], entries: Entry[], findings: Finding[]): void {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    findings.push(meta(toPosix(relative(root, dir)) || '.', 'unreadable', 'filesystem'));
    return;
  }
  for (const name of names) {
    const abs = join(dir, name);
    const rel = toPosix(relative(root, abs));
    let st;
    try {
      st = lstatSync(abs);
    } catch {
      findings.push(meta(rel, 'unreadable', 'filesystem'));
      continue;
    }
    const isDir = st.isDirectory();
    if (exclude.some((p) => matchesPath(rel, isDir, p))) continue;
    if (st.isSymbolicLink()) {
      // 심볼릭 링크·정션은 따라가지 않는다(저장소 밖 노출·순환 방지)
      entries.push({ rel, kind: 'symlink', size: 0 });
    } else if (isDir) {
      entries.push({ rel, kind: 'dir', size: 0 });
      walk(root, abs, exclude, entries, findings);
    } else if (st.isFile()) {
      entries.push({ rel, kind: 'file', size: st.size });
    } else {
      findings.push(meta(rel, 'unreadable', 'filesystem'));
    }
  }
}

/** 파일·폴더 이름 검사. 규칙은 이름에만, 금칙어는 경로 전체에서 부모 경로에 없던 것만 보고한다. */
function scanName(rel: string, denylist: Denylist, rules: Rule[]): Finding[] {
  const cut = rel.lastIndexOf('/');
  const name = rel.slice(cut + 1);
  const parent = cut >= 0 ? rel.slice(0, cut) : '';
  const out = scanText(name, rel, denylist, rules).map((f) => ({ ...f, line: 0, ruleId: `filename-${f.ruleId}` }));
  const known = new Set([...findTerms(name, denylist), ...findTerms(parent, denylist)]);
  for (const term of findTerms(rel, denylist)) {
    if (!known.has(term)) {
      out.push({ file: rel, line: 0, ruleId: 'filename-denylist-term', category: 'denylist', masked: maskValue(term) });
    }
  }
  // exact 항목: 경로 구분자 `/` 를 공백으로 보고 폴더를 넘어 이어진 구문을 찾는다
  const asWords = (p: string) => p.split('/').join(' ');
  const knownExact = new Set([...findExact(name, denylist), ...findExact(asWords(parent), denylist)]);
  for (const phrase of findExact(asWords(rel), denylist)) {
    if (!knownExact.has(phrase)) {
      out.push({ file: rel, line: 0, ruleId: 'filename-denylist-exact', category: 'denylist', masked: maskValue(phrase) });
    }
  }
  return out;
}

/** 텍스트로 읽을 수 있으면 디코딩 결과 목록, 바이너리면 null. */
function decodeTexts(buf: Buffer): string[] | null {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return [new TextDecoder('utf-16le').decode(buf.subarray(2))];
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return [new TextDecoder('utf-16be').decode(buf.subarray(2))];
  if (buf.includes(0)) return null;
  const utf8 = new TextDecoder('utf-8').decode(buf);
  if (!utf8.includes('\uFFFD')) return [utf8];
  return [utf8, new TextDecoder('euc-kr').decode(buf)];
}

/** With exemptions: other rules see the original text, the denylist sees the text with the exempt phrases redacted. */
function scanWithExemptions(text: string, rel: string, denylist: Denylist, rules: Rule[], bundle: boolean, phrases: Exemption[]): Finding[] {
  if (phrases.length === 0) return scanText(text, rel, denylist, rules, bundle);
  return [
    ...scanText(text, rel, { ...denylist, terms: [], exact: [] }, rules, bundle),
    ...scanText(applyExemptions(text, phrases), rel, { ...denylist, colors: [] }, [], bundle),
  ];
}

function scanFileContent(rel: string, buf: Buffer, denylist: Denylist, rules: Rule[], bundle: boolean, phrases: Exemption[] = []): Finding[] {
  const ext = extname(rel).toLowerCase();
  if (ext === '.map') return [meta(rel, 'build-sourcemap', 'build')];
  const image = detectImage(buf);
  if (image) {
    const hasMeta = image === 'png' ? pngMetadataChunks(buf).length > 0 : jpegHasMetadata(buf);
    return hasMeta ? [meta(rel, 'image-metadata', 'image')] : [];
  }
  // 이미지 확장자인데 시그니처가 맞지 않으면 무엇인지 알 수 없으므로 실패시킨다
  if (IMAGE_EXT.has(ext)) return [meta(rel, 'binary-unreviewed', 'binary')];
  const texts = decodeTexts(buf);
  if (!texts) return SKIPPABLE_BINARY_EXT.has(ext) ? [] : [meta(rel, 'binary-unreviewed', 'binary')];
  const out: Finding[] = [];
  const seen = new Set<string>();
  texts.forEach((text, i) => {
    for (const f of scanWithExemptions(text, rel, denylist, rules, bundle, phrases)) {
      const key = `${f.line}|${f.ruleId}|${f.masked}`;
      if (i > 0 && seen.has(key)) continue;
      seen.add(key);
      out.push(f);
    }
  });
  return out;
}

/** 빌드된 index.html 에 connect-src 'self' 를 담은 CSP meta 가 있는지 확인한다. */
/** CSP 문자열을 지시어 → 출처 목록으로 나눈다(지시어 이름은 소문자, 처음 나온 것만 유효). */
export function parseCsp(policy: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/).filter(Boolean);
    if (name && !out.has(name.toLowerCase())) out.set(name.toLowerCase(), sources);
  }
  return out;
}

const onlySelf = (sources: string[] | undefined) => sources?.length === 1 && sources[0] === "'self'";

/** 빌드 HTML 에 default-src 와 connect-src 가 정확히 'self' 뿐인 CSP meta 가 있어야 한다. */
export function checkCsp(html: string, file = 'dist/index.html'): Finding[] {
  const ok = [...html.matchAll(/<meta\b[^>]*>/gi)].some(([tag]) => {
    if (!/http-equiv\s*=\s*["']?content-security-policy["'\s/>]/i.test(tag)) return false;
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (!content) return false;
    const policy = parseCsp(content[1] ?? content[2]);
    return onlySelf(policy.get('default-src')) && onlySelf(policy.get('connect-src'));
  });
  return ok ? [] : [meta(file, 'build-missing-csp', 'build')];
}

export interface ScanDirectoryOptions {
  root: string;
  denylist: Denylist;
  rules: Rule[];
  /** scan-ignore: 정규식 규칙만 건너뛴다. 금칙어·이름 검사는 그대로 적용된다. */
  ignore?: string[];
  maxFileBytes?: number;
  /** dist 같은 번들 산출물 검사. 내부 호스트 규칙에서 JS 속성 접근 문맥을 제외한다(파일 이름 검사는 그대로). */
  bundle?: boolean;
  /** 보고·허용 목록 판정에 쓰는 경로 앞에 붙일 저장소 기준 접두어(예: `dist/`). 파일 읽기에는 쓰지 않는다. */
  pathPrefix?: string;
  /** Location-scoped denylist exemptions, looked up by the reported path (with pathPrefix). */
  exemptions?: ExemptionLookup;
}

/** pathPrefix 는 비어 있거나 `/` 로 끝나야 하고 `\\`·`..` 를 담을 수 없다. */
export function assertPathPrefix(prefix: string): void {
  if (prefix !== '' && (!prefix.endsWith('/') || prefix.includes('\\') || prefix.includes('..'))) {
    throw new Error(`pathPrefix 가 올바르지 않습니다: 비어 있거나 '/' 로 끝나야 하며 '\\'·'..' 는 쓸 수 없습니다`);
  }
}

export function scanDirectory(opts: ScanDirectoryOptions): Finding[] {
  assertPathPrefix(opts.pathPrefix ?? '');
  const walked: Finding[] = [];
  const entries: Entry[] = [];
  walk(opts.root, opts.root, DEFAULT_IGNORE, entries, walked);
  const prefix = opts.pathPrefix ?? '';
  const findings: Finding[] = walked.map((f) => ({ ...f, file: `${prefix}${f.file}` }));
  const ignore = opts.ignore ?? [];
  const maxBytes = opts.maxFileBytes ?? MAX_FILE_BYTES;
  for (const e of entries) {
    const name = `${prefix}${e.rel}`;
    findings.push(...scanName(name, opts.denylist, opts.rules));
    if (e.kind === 'symlink') {
      findings.push(meta(name, 'symlink', 'filesystem'));
      continue;
    }
    if (e.kind !== 'file') continue;
    if (e.size > maxBytes) {
      findings.push(meta(name, 'too-large', 'filesystem'));
      continue;
    }
    let buf: Buffer;
    try {
      buf = readFileSync(join(opts.root, e.rel));
    } catch {
      findings.push(meta(name, 'unreadable', 'filesystem'));
      continue;
    }
    const rules = ignore.some((p) => matchesPath(e.rel, false, p)) ? [] : opts.rules;
    findings.push(...scanFileContent(name, buf, opts.denylist, rules, opts.bundle ?? false, opts.exemptions?.(name) ?? []));
  }
  return findings;
}
