import { addDays } from '@synthetic/world';
import type { DimIndex } from './aggregate';
import type { FactRow } from './domain';

/** 화면에 그리는 요일 순서(월~일). 값은 Date.getUTCDay(). */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

const weekdays = new Map<string, number>();
/** 0 = 일요일 ~ 6 = 토요일. 날짜 문자열마다 한 번만 계산한다. */
export function weekdayOf(date: string): number {
  let w = weekdays.get(date);
  if (w === undefined) {
    w = new Date(`${date}T00:00:00Z`).getUTCDay();
    weekdays.set(date, w);
  }
  return w;
}

export interface WeekdayAvg { weekday: number; avg: number; days: number }

/** 요일별 일평균. 기간 안 그 요일의 날 수로 나눈다(행이 없는 날도 센다). 월요일부터. */
export function weekdayPattern(rows: readonly FactRow[], from: string, to: string): WeekdayAvg[] {
  const sums = new Map<number, number>();
  const days = new Map<number, number>();
  for (let d = from; d <= to; d = addDays(d, 1)) days.set(weekdayOf(d), (days.get(weekdayOf(d)) ?? 0) + 1);
  for (const r of rows) if (r.date >= from && r.date <= to) sums.set(weekdayOf(r.date), (sums.get(weekdayOf(r.date)) ?? 0) + r.amount);
  return WEEK_ORDER.map((weekday) => {
    const n = days.get(weekday) ?? 0;
    return { weekday, avg: n > 0 ? (sums.get(weekday) ?? 0) / n : 0, days: n };
  });
}

export interface CrossTab { rows: string[]; cols: string[]; values: number[][] }

/** 행 키 × 열 키 금액. 목록에 없는 키의 행은 버린다. */
export function crossTab(rows: readonly FactRow[], rowOf: (r: FactRow) => string, colOf: (r: FactRow) => string, rowKeys: readonly string[], colKeys: readonly string[]): CrossTab {
  const ri = new Map(rowKeys.map((k, i) => [k, i]));
  const ci = new Map(colKeys.map((k, i) => [k, i]));
  const values = rowKeys.map(() => colKeys.map(() => 0));
  for (const r of rows) {
    const i = ri.get(rowOf(r));
    const j = ci.get(colOf(r));
    if (i !== undefined && j !== undefined) values[i][j] += r.amount;
  }
  return { rows: [...rowKeys], cols: [...colKeys], values };
}

export function countryGenre(rows: readonly FactRow[], idx: DimIndex, countries: readonly string[], genres: readonly string[]): CrossTab {
  return crossTab(rows, (r) => idx.country.get(r.contentId) ?? '', (r) => idx.genre.get(r.contentId) ?? '', countries, genres);
}

/** "그 외" 조각의 키. 실제 키와 겹치지 않게 제어 문자를 앞에 붙인다(실제 키는 id·장르·국가 코드라 제어 문자가 없다). */
export const OTHER = '\0other';

/** 값 큰 순 n 개(1 보다 작으면 1)와 나머지 합(OTHER). 0 인 항목은 빼고, 나머지가 0 이면 OTHER 를 붙이지 않는다. 같은 값은 키 순. */
export function topWithOther(sums: ReadonlyMap<string, number>, count: number): { key: string; value: number }[] {
  const list = [...sums].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const n = count < 1 ? 1 : count;
  const head = list.slice(0, n).map(([key, value]) => ({ key, value }));
  const rest = list.slice(n).reduce((s, [, v]) => s + v, 0);
  return rest > 0 ? [...head, { key: OTHER, value: rest }] : head;
}
