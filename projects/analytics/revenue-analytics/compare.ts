import { addDays, daysBetween } from '@synthetic/world';
import type { Range } from './aggregate';
import { daysInMonth, prevMonth } from './analytics';
import { pctChange, type FactRow } from './domain';

/** 같은 길이의 바로 앞 기간. */
export function previousRange(range: Range): Range {
  const span = daysBetween(range.from, range.to) + 1;
  return { from: addDays(range.from, -span), to: addDays(range.from, -1) };
}

/** 누적 합. null 은 더하지 않고 null 로 둔다(선이 끊긴다). */
export function runningTotal(values: readonly (number | null)[]): (number | null)[] {
  let sum = 0;
  return values.map((v) => (v === null ? null : (sum += v)));
}

const dd = (n: number) => String(n).padStart(2, '0');

function dailySums(rows: readonly FactRow[], from: string, to: string): Map<string, number> {
  const sums = new Map<string, number>();
  for (const r of rows) if (r.date >= from && r.date <= to) sums.set(r.date, (sums.get(r.date) ?? 0) + r.amount);
  return sums;
}

export interface MonthLine { key: string; daily: (number | null)[]; cumulative: (number | null)[] }

/** 기준일이 든 달과 앞 두 달의 일별 금액(1~31일 칸)과 누적. 그 달에 없는 날과 기준일 뒤는 null. 기준일 달이 먼저. */
export function recentMonths(rows: readonly FactRow[], ref: string): MonthLine[] {
  const m0 = ref.slice(0, 7);
  const m1 = prevMonth(m0);
  const m2 = prevMonth(m1);
  const sums = dailySums(rows, `${m2}-01`, ref);
  return [m0, m1, m2].map((key) => {
    const last = daysInMonth(key);
    const daily = Array.from({ length: 31 }, (_, i) => {
      const date = `${key}-${dd(i + 1)}`;
      return i + 1 > last || date > ref ? null : (sums.get(date) ?? 0);
    });
    return { key, daily, cumulative: runningTotal(daily) };
  });
}

export interface YearOverlay {
  lines: { key: string; values: (number | null)[] }[];
  growth: number | null;
  current: Range;
  previous: Range;
}

/**
 * 데이터가 있는 연도마다 1~12월 금액 선. 달이 데이터 기간과 겹치지 않으면 null, 기준일 뒤 행은 세지 않는다.
 * growth = 올해 1월 1일~기준일 ÷ 작년 같은 구간 − 1. 작년 1월 1일이 데이터 시작일 전이면 null. 2월 29일은 작년 2월 28일로 맞춘다.
 */
export function yearOverlay(rows: readonly FactRow[], dataStart: string, asOf: string): YearOverlay {
  const sums = new Map<string, number>();
  for (const r of rows) if (r.date >= dataStart && r.date <= asOf) sums.set(r.date.slice(0, 7), (sums.get(r.date.slice(0, 7)) ?? 0) + r.amount);
  const firstYear = Number(dataStart.slice(0, 4));
  const lastYear = Number(asOf.slice(0, 4));
  const lines = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => {
    const y = String(firstYear + i);
    const values = Array.from({ length: 12 }, (_, m) => {
      const ym = `${y}-${dd(m + 1)}`;
      const outside = `${ym}-${dd(daysInMonth(ym))}` < dataStart || `${ym}-01` > asOf;
      return outside ? null : (sums.get(ym) ?? 0);
    });
    return { key: y, values };
  });
  const prevYear = lastYear - 1;
  const md = asOf.slice(5);
  const prevEnd = md === '02-29' ? `${prevYear}-02-28` : `${prevYear}-${md}`;
  const current = { from: `${lastYear}-01-01`, to: asOf };
  const previous = { from: `${prevYear}-01-01`, to: prevEnd };
  const total = (r: Range) => rows.reduce((s, x) => (x.date >= r.from && x.date <= r.to ? s + x.amount : s), 0);
  const growth = previous.from < dataStart ? null : pctChange(total(current), total(previous));
  return { lines, growth, current, previous };
}
