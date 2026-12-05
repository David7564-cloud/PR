/** 경력 기간(브라우저용, zod 없음). 연월 "YYYY-MM". */
const toIndex = (ym: string): number => {
  const [y, m] = ym.split('-').map(Number);
  return y * 12 + (m - 1);
};

export function monthsBetween(start: string, end: string): number {
  return Math.max(0, toIndex(end) - toIndex(start));
}

/** 가장 이른 시작 연월부터 기준일(YYYY-MM-DD)의 연월까지. */
export function careerSpan(starts: readonly string[], asOf: string): { years: number; months: number } {
  const first = [...starts].sort()[0];
  const total = monthsBetween(first, asOf.slice(0, 7));
  return { years: Math.floor(total / 12), months: total % 12 };
}

export const formatYm = (ym: string): string => ym.replace('-', '.');
