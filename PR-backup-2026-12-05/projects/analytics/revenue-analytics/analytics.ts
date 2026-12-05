import type { ChartPoint } from '@shared/components/charts';
import type { CsvColumn } from '@shared/demo-kit/csv';
import { addDays, dateRange, daysBetween } from '@synthetic/world';
import { pctChange, sumBetween, type Channel, type Content, type FactRow } from './domain';

export interface Change { value: number; prev: number; change: number | null }
export interface Kpi { total: number; day: Change; month: Change & { days: number } }

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function prevMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/**
 * KPI. total = 기간 합계, day = 기준일 ÷ 전날, month = 이번 달 1일~기준일 ÷ 지난달 1일~같은 날(지난달이 짧으면 말일).
 */
export function computeKpi(rows: readonly FactRow[], asOf: string, period: number): Kpi {
  const yesterday = addDays(asOf, -1);
  const day = sumBetween(rows, asOf, asOf);
  const prevDay = sumBetween(rows, yesterday, yesterday);
  const ym = asOf.slice(0, 7);
  const dom = Number(asOf.slice(8, 10));
  const pm = prevMonth(ym);
  const pmEnd = `${pm}-${String(Math.min(dom, daysInMonth(pm))).padStart(2, '0')}`;
  const mtd = sumBetween(rows, `${ym}-01`, asOf);
  const prevMtd = sumBetween(rows, `${pm}-01`, pmEnd);
  return {
    total: sumBetween(rows, addDays(asOf, -(period - 1)), asOf),
    day: { value: day, prev: prevDay, change: pctChange(day, prevDay) },
    month: { value: mtd, prev: prevMtd, change: pctChange(mtd, prevMtd), days: dom },
  };
}

/** 날짜별 합계. 행이 없는 날은 0. 라벨은 MM-DD. */
export function dailyTotals(rows: readonly FactRow[], from: string, to: string): ChartPoint[] {
  const sums = new Map<string, number>();
  for (const r of rows) if (r.date >= from && r.date <= to) sums.set(r.date, (sums.get(r.date) ?? 0) + r.amount);
  return dateRange(from, to).map((d) => ({ label: d.slice(5), value: sums.get(d) ?? 0 }));
}

export interface ShareSeries { key: string; label: string; values: number[] }
export interface ShareData { categories: string[]; series: ShareSeries[] }

/** 채널별 합계를 구간으로 묶는다. 기간이 14일 이하면 하루, 그보다 길면 7일 구간(마지막 구간은 짧을 수 있음). 합계 0 인 채널은 뺀다. */
export function channelShare(rows: readonly FactRow[], channels: readonly Channel[], from: string, to: string): ShareData {
  const span = daysBetween(from, to) + 1;
  const size = span <= 14 ? 1 : 7;
  const count = Math.ceil(span / size);
  const categories = Array.from({ length: count }, (_, i) => addDays(from, i * size).slice(5));
  const values = new Map(channels.map((c) => [c.id, Array.from({ length: count }, () => 0)]));
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    const list = values.get(r.channelId);
    if (list) list[Math.floor(daysBetween(from, r.date) / size)] += r.amount;
  }
  const series = channels
    .map((c) => ({ key: c.id, label: c.name, values: values.get(c.id)! }))
    .filter((s) => s.values.some((v) => v > 0));
  return { categories, series };
}

export interface RankRow { rank: number; contentId: string; name: string; partner: string; type: string; amount: number; units: number; share: number; change: number | null }

/** 기간 [from, to] 콘텐츠 랭킹. change 는 바로 앞 같은 길이 기간 대비. 금액 내림차순, 같으면 id 순. */
export function ranking(rows: readonly FactRow[], contents: readonly Content[], from: string, to: string): RankRow[] {
  const span = daysBetween(from, to) + 1;
  const prevFrom = addDays(from, -span);
  const prevTo = addDays(from, -1);
  const cur = new Map<string, { amount: number; units: number }>();
  const prev = new Map<string, number>();
  for (const r of rows) {
    if (r.date >= from && r.date <= to) {
      const c = cur.get(r.contentId) ?? { amount: 0, units: 0 };
      c.amount += r.amount;
      c.units += r.units;
      cur.set(r.contentId, c);
    } else if (r.date >= prevFrom && r.date <= prevTo) {
      prev.set(r.contentId, (prev.get(r.contentId) ?? 0) + r.amount);
    }
  }
  const total = [...cur.values()].reduce((s, v) => s + v.amount, 0);
  const byId = new Map(contents.map((c) => [c.id, c]));
  return [...cur.entries()]
    .map(([id, v]) => {
      const c = byId.get(id);
      return {
        rank: 0,
        contentId: id,
        name: c?.name ?? id,
        partner: c?.partner ?? '',
        type: c?.type ?? '',
        amount: v.amount,
        units: v.units,
        share: total > 0 ? v.amount / total : 0,
        change: pctChange(v.amount, prev.get(id) ?? 0),
      };
    })
    .sort((a, b) => b.amount - a.amount || a.contentId.localeCompare(b.contentId))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/** 콘텐츠 이름·파트너·id 에 검색어(대소문자 무시)가 들어 있는지. 빈 검색어는 모두 통과. */
export function matchesSearch(r: Pick<RankRow, 'name' | 'partner' | 'contentId'>, q: string): boolean {
  const s = q.trim().toLowerCase();
  return s === '' || [r.name, r.partner, r.contentId].some((x) => x.toLowerCase().includes(s));
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export const RANKING_CSV_COLUMNS: CsvColumn<RankRow>[] = [
  { header: 'rank', value: (r) => r.rank },
  { header: 'content_id', value: (r) => r.contentId },
  { header: 'content_name', value: (r) => r.name },
  { header: 'partner', value: (r) => r.partner },
  { header: 'type', value: (r) => r.type },
  { header: 'amount_virtual', value: (r) => r.amount },
  { header: 'units', value: (r) => r.units },
  { header: 'share_pct', value: (r) => round1(r.share * 100) },
  { header: 'change_pct', value: (r) => (r.change === null ? '' : round1(r.change * 100)) },
];
