import { EXCLUDE_THRESHOLD, REVIEW_THRESHOLD, type MatchResult, type PartnerRef } from './domain';

/** 이름 비교에서 버리는 흔한 단어. */
const STOP_WORDS = new Set(['studio', 'demo']);

/**
 * 이름 비교 키: NFKC·소문자 → 글자·숫자(어느 문자 체계든) 아닌 것으로 나눔 → 흔한 단어 제거 → 이어 붙인 뒤 글자 부분 + 숫자 부분.
 * 대소문자·띄어쓰기·어순·하이픈·괄호 접미어 차이를 흡수한다. 흔한 단어만 있는 이름("Studio")은 그 단어들로 비교하고,
 * 글자·숫자가 하나도 없으면 빈 키(어떤 이름과도 같다고 보지 않음).
 */
export function nameKey(name: string): string {
  const words = name
    .normalize('NFKC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== '');
  const kept = words.filter((w) => !STOP_WORDS.has(w));
  const joined = (kept.length > 0 ? kept : words).join('');
  return joined.replace(/\p{Nd}/gu, '') + joined.replace(/[^\p{Nd}]/gu, '');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 0~1 유사도(소수 둘째 자리). 둘 중 하나가 비면 0. */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  return Math.round((1 - levenshtein(a, b) / Math.max(a.length, b.length)) * 100) / 100;
}

export type MatchClass = 'exclude' | 'review' | 'clear';

/** 같은 주소면 바로 일치(1.0). 아니면 이름 키 유사도가 가장 높은 기존 파트너. REVIEW_THRESHOLD 미만이면 null. */
export function matchPartner(c: { name: string; email: string | null }, partners: readonly PartnerRef[]): MatchResult | null {
  const email = c.email?.toLowerCase() ?? null;
  if (email) {
    const same = partners.find((p) => p.email.toLowerCase() === email);
    if (same) return { partnerName: same.name, score: 1, by: 'email' };
  }
  const key = nameKey(c.name);
  let best: MatchResult | null = null;
  for (const p of partners) {
    const score = similarity(key, nameKey(p.name));
    if (!best || score > best.score) best = { partnerName: p.name, score, by: 'name' };
  }
  return best && best.score >= REVIEW_THRESHOLD ? best : null;
}

export function classifyMatch(m: MatchResult | null): MatchClass {
  if (!m) return 'clear';
  return m.score >= EXCLUDE_THRESHOLD ? 'exclude' : 'review';
}
