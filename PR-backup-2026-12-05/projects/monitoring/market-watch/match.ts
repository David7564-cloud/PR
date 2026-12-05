/** 이 점수 이상이면 "우리 채널 취급"으로 판정한다(임의 기준값). */
export const MATCH_THRESHOLD = 0.8;
/** 이 점수 이상 MATCH_THRESHOLD 미만이면 "확인 필요"(임의 기준값). */
export const REVIEW_THRESHOLD = 0.6;

export type Judgement = 'carried' | 'review' | 'not-carried';
export interface CatalogEntry { id: string; name: string }
export interface MatchResult { judgement: Judgement; score: number; matchId: string | null; matchName: string | null }

/** 단어 안의 아포스트로피(' ’ ʼ). 지우고 앞뒤를 붙인다("Tide's" → "tides"). */
const APOSTROPHES = /['’ʼ]/gu;
const DECIMAL_DIGIT = /\p{Nd}/u;

/** 십진 숫자 한 글자의 값. 유니코드의 십진 숫자는 0~9 가 연속된 묶음이라 묶음 시작에서의 거리로 구한다. */
function digitValue(ch: string): number {
  const cp = ch.codePointAt(0) ?? 0;
  let start = cp;
  while (start > 0 && DECIMAL_DIGIT.test(String.fromCodePoint(start - 1))) start -= 1;
  return (cp - start) % 10;
}

/** NFKC·소문자, 아포스트로피 붙이기, 글자와 숫자 사이 띄우기, 글자·숫자 외 문자는 공백 하나로. */
export function normalizeName(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(APOSTROPHES, '')
    .replace(/(\p{L})(\p{N})/gu, '$1 $2')
    .replace(/(\p{N})(\p{L})/gu, '$1 $2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * 정규화한 토큰(중복 없음, 처음 나온 순서). 숫자 토큰은 어느 문자 체계의 십진 숫자든 ASCII 값으로 바꾸고
 * 앞자리 0 을 뗀다("07"·"٠٧" → "7").
 */
export function nameTokens(raw: string): string[] {
  const out: string[] = [];
  for (const tok of normalizeName(raw).split(' ')) {
    if (!tok) continue;
    const t = /^\p{Nd}+$/u.test(tok) ? [...tok].map(digitValue).join('').replace(/^0+(?=\d)/u, '') : tok;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/** 토큰 집합의 Dice 계수 2|A∩B| / (|A|+|B|), 소수 둘째 자리 반올림. 한쪽이라도 비면 0. */
export function tokenSimilarity(a: string, b: string): number {
  const A = nameTokens(a);
  const B = new Set(nameTokens(b));
  if (A.length === 0 || B.size === 0) return 0;
  const common = A.filter((t) => B.has(t)).length;
  return Math.round(((2 * common) / (A.length + B.size)) * 100) / 100;
}

export function judge(score: number): Judgement {
  if (score >= MATCH_THRESHOLD) return 'carried';
  return score >= REVIEW_THRESHOLD ? 'review' : 'not-carried';
}

/** 카탈로그에서 가장 닮은 항목(동점이면 카탈로그 순서가 앞선 것)과 판정. 미취급이면 후보를 비운다. */
export function matchToCatalog(name: string, catalog: readonly CatalogEntry[]): MatchResult {
  let best: CatalogEntry | null = null;
  let bestScore = 0;
  for (const entry of catalog) {
    const score = tokenSimilarity(name, entry.name);
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }
  const judgement = judge(bestScore);
  if (best === null || judgement === 'not-carried') return { judgement, score: bestScore, matchId: null, matchName: null };
  return { judgement, score: bestScore, matchId: best.id, matchName: best.name };
}
