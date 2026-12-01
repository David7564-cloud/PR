import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Denylist {
  terms: string[];
  colors: string[];
  /** `exact:` 항목. NFKC·소문자, 내부 구분자는 공백 하나로 정리한 구문 */
  exact: string[];
  source: string;
}

/** exact 구문 내부 구분자로 인정하는 문자: 공백류·NBSP·제로폭 공백·밑줄·하이픈 */
const EXACT_SPLIT = /[\s ​_-]+/u;
const EXACT_SEP = EXACT_SPLIT.source;

function exactPhrase(raw: string): string {
  return raw.normalize('NFKC').toLowerCase().split(EXACT_SPLIT).filter(Boolean).join(' ');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

const exactRegexCache = new Map<string, RegExp>();
function exactRegex(phrase: string): RegExp {
  let re = exactRegexCache.get(phrase);
  if (!re) {
    const body = phrase.split(' ').map(escapeRegExp).join(EXACT_SEP);
    // 앞뒤가 문자·숫자가 아니어야 한다(Unicode 인식)
    re = new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'u');
    exactRegexCache.set(phrase, re);
  }
  return re;
}

/** 금칙어 목록 기본 위치. 저장소 밖에 둔다. */
export function defaultDenylistPath(): string {
  return process.env.DAVID_PORTFOLIO_DENYLIST ?? join(homedir(), '.david-portfolio', 'denylist.txt');
}

/** 공백 HTML 엔티티(&nbsp; &#160; &#xa0;)를 지운 뒤 NFKC·소문자로 바꾸고 문자·숫자만 남긴다. */
export function normalizeText(s: string): string {
  return s
    .replace(/&(?:nbsp|#160|#x0*a0);/gi, '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function parseDenylist(text: string, source: string): Denylist {
  const terms = new Set<string>();
  const colors = new Set<string>();
  const exact = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const exactLine = /^exact:(.*)$/i.exec(line);
    if (exactLine) {
      const phrase = exactPhrase(exactLine[1]);
      if (!phrase) throw new Error(`금칙어 목록의 exact: 항목 구문이 비어 있습니다: ${source}`);
      exact.add(phrase);
      continue;
    }
    const color = /^color:\s*(#[0-9a-fA-F]{6})$/.exec(line);
    if (color) {
      colors.add(color[1].toLowerCase());
      continue;
    }
    const norm = normalizeText(line);
    if (norm) terms.add(norm);
  }
  return { terms: [...terms], colors: [...colors], exact: [...exact], source };
}

/**
 * 파일이 없으면 null. 인코딩이 깨졌거나(NUL·U+FFFD) 항목이 0개면 오류를 던진다.
 * 잘못된 목록으로 "통과"하는 일을 막기 위함이다.
 */
export function loadDenylist(path: string = defaultDenylistPath()): Denylist | null {
  if (!existsSync(path)) return null;
  const text = readFileSync(path, 'utf8');
  if (text.includes('\0') || text.includes('\uFFFD')) {
    throw new Error(`금칙어 목록 인코딩이 올바르지 않습니다. UTF-8 로 저장하세요: ${path}`);
  }
  const denylist = parseDenylist(text, path);
  if (denylist.terms.length === 0 && denylist.colors.length === 0 && denylist.exact.length === 0) {
    throw new Error(`금칙어 목록이 비어 있습니다: ${path}`);
  }
  return denylist;
}

export function findTerms(text: string, denylist: Denylist): string[] {
  const norm = normalizeText(text);
  return denylist.terms.filter((t) => norm.includes(t));
}

/**
 * exact 항목 검사: 원문을 NFKC·소문자로만 바꿔(공백 엔티티는 공백으로) 단어 경계 정규식으로 찾는다.
 * 구분자 없이 붙은 형태(예: 두 단어를 붙여 쓴 것)는 찾지 않는다. 그런 형태는 일반 항목으로 따로 넣는다.
 */
export function findExact(text: string, denylist: Denylist): string[] {
  if (denylist.exact.length === 0) return [];
  const prepared = text.replace(/&(?:nbsp|#160|#x0*a0);/gi, ' ').normalize('NFKC').toLowerCase();
  return denylist.exact.filter((p) => exactRegex(p).test(prepared));
}

export function findColors(text: string, denylist: Denylist): string[] {
  const lower = text.toLowerCase();
  return denylist.colors.filter((c) => lower.includes(c));
}
