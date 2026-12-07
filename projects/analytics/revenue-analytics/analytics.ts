import type { ChartPoint } from '@shared/components/charts';
import type { CsvColumn } from '@shared/demo-kit/csv';
import { addDays, dateRange, daysBetween } from '@synthetic/world';
import { pctChange, type Catalog, type Content, type FactRow, type Payment } from './domain';

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function prevMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** 날짜별 합계. 행이 없는 날은 0. 라벨은 MM-DD. */
export function dailyTotals(rows: readonly FactRow[], from: string, to: string): ChartPoint[] {
  const sums = new Map<string, number>();
  for (const r of rows) if (r.date >= from && r.date <= to) sums.set(r.date, (sums.get(r.date) ?? 0) + r.amount);
  return dateRange(from, to).map((d) => ({ label: d.slice(5), value: sums.get(d) ?? 0 }));
}

export interface RankRow {
  rank: number;
  /** 바로 앞 같은 길이 기간의 순위. 그때 금액이 없었으면 null. */
  prevRank: number | null;
  contentId: string;
  name: string;
  partner: string;
  partnerId: string;
  type: string;
  amount: number;
  units: number;
  buyers: number;
  share: number;
  change: number | null;
}

const byAmount = <T extends { amount: number }>(idOf: (x: T) => string) => (a: T, b: T) => b.amount - a.amount || idOf(a).localeCompare(idOf(b));

/** 바로 앞 같은 길이 기간. */
function priorSpan(from: string, to: string): { from: string; to: string } {
  const span = daysBetween(from, to) + 1;
  return { from: addDays(from, -span), to: addDays(from, -1) };
}

/** 기간 [from, to] 콘텐츠 랭킹. change·prevRank 는 바로 앞 같은 길이 기간 기준. 금액 내림차순, 같으면 id 순. */
export function ranking(rows: readonly FactRow[], contents: readonly Content[], from: string, to: string): RankRow[] {
  const prior = priorSpan(from, to);
  const cur = new Map<string, { amount: number; units: number; buyers: number }>();
  const prev = new Map<string, number>();
  for (const r of rows) {
    if (r.date >= from && r.date <= to) {
      const c = cur.get(r.contentId) ?? { amount: 0, units: 0, buyers: 0 };
      c.amount += r.amount;
      c.units += r.units;
      c.buyers += r.buyers;
      cur.set(r.contentId, c);
    } else if (r.date >= prior.from && r.date <= prior.to) {
      prev.set(r.contentId, (prev.get(r.contentId) ?? 0) + r.amount);
    }
  }
  const prevRank = new Map(
    [...prev].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id], i) => [id, i + 1]),
  );
  const total = [...cur.values()].reduce((s, v) => s + v.amount, 0);
  const byId = new Map(contents.map((c) => [c.id, c]));
  return [...cur.entries()]
    .map(([id, v]) => {
      const c = byId.get(id);
      return {
        rank: 0,
        prevRank: prevRank.get(id) ?? null,
        contentId: id,
        name: c?.name ?? id,
        partner: c?.partner ?? '',
        partnerId: c?.partnerId ?? '',
        type: c?.type ?? '',
        amount: v.amount,
        units: v.units,
        buyers: v.buyers,
        share: total > 0 ? v.amount / total : 0,
        change: pctChange(v.amount, prev.get(id) ?? 0),
      };
    })
    .sort(byAmount((r) => r.contentId))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export const RANKING_CSV_COLUMNS: CsvColumn<RankRow>[] = [
  { header: 'rank', value: (r) => r.rank },
  { header: 'prev_rank', value: (r) => r.prevRank ?? '' },
  { header: 'content_id', value: (r) => r.contentId },
  { header: 'content_name', value: (r) => r.name },
  { header: 'partner', value: (r) => r.partner },
  { header: 'type', value: (r) => r.type },
  { header: 'amount_virtual', value: (r) => r.amount },
  { header: 'units', value: (r) => r.units },
  { header: 'buyers', value: (r) => r.buyers },
  { header: 'share_pct', value: (r) => round1(r.share * 100) },
  { header: 'change_pct', value: (r) => (r.change === null ? '' : round1(r.change * 100)) },
];

export interface PartnerRow {
  rank: number;
  partnerId: string;
  name: string;
  country: string;
  /** 담당자 이름 */
  manager: string;
  amount: number;
  buyers: number;
  /** 기간에 금액이 있는 콘텐츠 수 */
  contents: number;
  share: number;
  change: number | null;
}

/** 기간 [from, to] 파트너 랭킹. change 는 바로 앞 같은 길이 기간 대비. 금액 내림차순, 같으면 id 순. */
export function partnerRanking(rows: readonly FactRow[], catalog: Catalog, from: string, to: string): PartnerRow[] {
  const partnerOf = new Map(catalog.contents.map((c) => [c.id, c.partnerId]));
  const managerName = new Map(catalog.managers.map((m) => [m.id, m.name]));
  const prior = priorSpan(from, to);
  const cur = new Map<string, { amount: number; buyers: number; contents: Set<string> }>();
  const prev = new Map<string, number>();
  for (const r of rows) {
    const p = partnerOf.get(r.contentId);
    if (p === undefined) continue;
    if (r.date >= from && r.date <= to) {
      const c = cur.get(p) ?? { amount: 0, buyers: 0, contents: new Set<string>() };
      c.amount += r.amount;
      c.buyers += r.buyers;
      if (r.amount > 0) c.contents.add(r.contentId);
      cur.set(p, c);
    } else if (r.date >= prior.from && r.date <= prior.to) {
      prev.set(p, (prev.get(p) ?? 0) + r.amount);
    }
  }
  const total = [...cur.values()].reduce((s, v) => s + v.amount, 0);
  const byId = new Map(catalog.partners.map((p) => [p.id, p]));
  return [...cur.entries()]
    .map(([id, v]) => {
      const p = byId.get(id);
      return {
        rank: 0,
        partnerId: id,
        name: p?.name ?? id,
        country: p?.country ?? '',
        manager: (p && managerName.get(p.manager)) ?? '',
        amount: v.amount,
        buyers: v.buyers,
        contents: v.contents.size,
        share: total > 0 ? v.amount / total : 0,
        change: pctChange(v.amount, prev.get(id) ?? 0),
      };
    })
    .sort(byAmount((r) => r.partnerId))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/** 한 파트너의 콘텐츠 랭킹 상위 n(점유율은 그 파트너 안). */
export function partnerTop(rows: readonly FactRow[], catalog: Catalog, partnerId: string, from: string, to: string, n = 10): RankRow[] {
  const ids = new Set(catalog.contents.filter((c) => c.partnerId === partnerId).map((c) => c.id));
  return ranking(rows.filter((r) => ids.has(r.contentId)), catalog.contents, from, to).slice(0, n);
}

/** 콘텐츠 하나의 일별 금액(빈 날 0). */
export function contentDaily(rows: readonly FactRow[], contentId: string, from: string, to: string): ChartPoint[] {
  return dailyTotals(rows.filter((r) => r.contentId === contentId), from, to);
}

export interface DailyRow { date: string; amount: number; cancel: number; net: number; units: number; buyers: number; contents: number }

/** 기간의 날마다 한 줄(행이 없는 날도 0). net = 금액 − 취소, contents = 그날 금액이 있는 콘텐츠 수. 날짜 오름차순. */
export function dailyTable(rows: readonly FactRow[], from: string, to: string): DailyRow[] {
  const map = new Map(dateRange(from, to).map((date) => [date, { date, amount: 0, cancel: 0, net: 0, units: 0, buyers: 0, ids: new Set<string>() }]));
  for (const r of rows) {
    const d = map.get(r.date);
    if (!d) continue;
    d.amount += r.amount;
    d.cancel += r.cancelAmount;
    d.units += r.units;
    d.buyers += r.buyers;
    if (r.amount > 0) d.ids.add(r.contentId);
  }
  return [...map.values()].map(({ ids, ...d }) => ({ ...d, net: d.amount - d.cancel, contents: ids.size }));
}

export const DAILY_CSV_COLUMNS: CsvColumn<DailyRow>[] = [
  { header: 'date', value: (r) => r.date },
  { header: 'amount_virtual', value: (r) => r.amount },
  { header: 'cancel_virtual', value: (r) => r.cancel },
  { header: 'net_virtual', value: (r) => r.net },
  { header: 'units', value: (r) => r.units },
  { header: 'buyers', value: (r) => r.buyers },
  { header: 'contents', value: (r) => r.contents },
];

export interface PaymentRow { paymentId: string; amount: number; cancel: number; units: number; buyers: number; share: number; avgTicket: number | null }

/** 기간 [from, to] 결제수단 요약. 카탈로그의 모든 결제수단(금액 0 포함), 금액 내림차순·같으면 id 순. avgTicket = 금액 ÷ 건수. */
export function paymentSummary(rows: readonly FactRow[], payments: readonly Payment[], from: string, to: string): { rows: PaymentRow[]; total: number } {
  const map = new Map(payments.map((p) => [p.id, { paymentId: p.id, amount: 0, cancel: 0, units: 0, buyers: 0 }]));
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    const p = map.get(r.paymentId);
    if (!p) continue;
    p.amount += r.amount;
    p.cancel += r.cancelAmount;
    p.units += r.units;
    p.buyers += r.buyers;
  }
  const total = [...map.values()].reduce((s, p) => s + p.amount, 0);
  const list = [...map.values()]
    .map((p) => ({ ...p, share: total > 0 ? p.amount / total : 0, avgTicket: p.units > 0 ? p.amount / p.units : null }))
    .sort(byAmount((p) => p.paymentId));
  return { rows: list, total };
}

/** 기준일까지 n 일(기본 3) 결제수단별 일별 금액. dates 는 오름차순, rows 는 카탈로그 순서. */
export function recentPaymentDays(rows: readonly FactRow[], payments: readonly Payment[], to: string, n = 3): { dates: string[]; rows: { paymentId: string; values: number[] }[] } {
  const dates = dateRange(addDays(to, -(n - 1)), to);
  const pos = new Map(dates.map((d, i) => [d, i]));
  const map = new Map(payments.map((p) => [p.id, dates.map(() => 0)]));
  for (const r of rows) {
    const i = pos.get(r.date);
    const list = map.get(r.paymentId);
    if (i !== undefined && list) list[i] += r.amount;
  }
  return { dates, rows: payments.map((p) => ({ paymentId: p.id, values: map.get(p.id)! })) };
}
