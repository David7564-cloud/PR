import { addDays, daysBetween, type CampaignKind } from '@synthetic/world';
import {
  BENCHMARK_DAYS, NEW_CONTENT_DAYS, sumBetween, TIER_FAST, TIER_STEADY,
  type CampaignInfo, type Catalog, type Content, type FactRow, type Selection,
} from './domain';
import { allowedContents, type DimIndex } from './aggregate';
import type { RankRow } from './analytics';

// ── 신규 콘텐츠 출발 지수 (자체 정의 규칙: 임의 기준값, 실제 운영 기준과 무관)
export type Tier = 'fast' | 'steady' | 'slow' | 'pending';
export const TIERS: readonly Tier[] = ['fast', 'steady', 'slow', 'pending'];

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** 기준일까지 최근 BENCHMARK_DAYS 일 동안 콘텐츠별 일평균(합계 ÷ BENCHMARK_DAYS)의 중앙값. 행이 없으면 0. */
export function benchmarkDaily(rows: readonly FactRow[], asOf: string): number {
  const from = addDays(asOf, -(BENCHMARK_DAYS - 1));
  const sums = new Map<string, number>();
  for (const r of rows) if (r.date >= from && r.date <= asOf) sums.set(r.contentId, (sums.get(r.contentId) ?? 0) + r.amount);
  return median([...sums.values()].map((v) => v / BENCHMARK_DAYS));
}

export function tierFor(index: number | null): Tier {
  if (index === null) return 'pending';
  if (index >= TIER_FAST) return 'fast';
  if (index >= TIER_STEADY) return 'steady';
  return 'slow';
}

export interface NewContentRow {
  contentId: string;
  name: string;
  partner: string;
  type: string;
  releaseDate: string;
  /** 공개일을 1일째로 센 경과 일수 */
  elapsed: number;
  /** 공개 후 N일(기준일까지) 누적 금액 */
  cumulative: number;
  dailyAvg: number | null;
  index: number | null;
  tier: Tier;
}

/**
 * 공개 NEW_CONTENT_DAYS 일 이내 콘텐츠의 공개 후 n 일 누적과 출발 지수.
 * 출발 지수 = (n 일 누적 ÷ n) ÷ benchmarkDaily, 소수 둘째 자리 반올림. n 일이 아직 안 지났으면 pending.
 */
export function newContent(rows: readonly FactRow[], contents: readonly Content[], asOf: string, n: number): NewContentRow[] {
  const bench = benchmarkDaily(rows, asOf);
  return contents
    .filter((c) => c.releaseDate <= asOf && daysBetween(c.releaseDate, asOf) < NEW_CONTENT_DAYS)
    .map((c) => {
      const elapsed = daysBetween(c.releaseDate, asOf) + 1;
      const end = addDays(c.releaseDate, n - 1);
      const cumulative = sumBetween(rows.filter((r) => r.contentId === c.id), c.releaseDate, end < asOf ? end : asOf);
      const dailyAvg = elapsed >= n ? cumulative / n : null;
      const index = dailyAvg !== null && bench > 0 ? Math.round((dailyAvg / bench) * 100) / 100 : null;
      return { contentId: c.id, name: c.name, partner: c.partner, type: c.type, releaseDate: c.releaseDate, elapsed, cumulative, dailyAvg, index, tier: tierFor(index) };
    })
    .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || a.contentId.localeCompare(b.contentId));
}

// ── 프로모션 전후 효과
export type EffectStatus = 'ok' | 'insufficient' | 'running';
export interface CampaignEffect {
  campaignId: string;
  contentId: string;
  name: string;
  channelId: string;
  kind: CampaignKind;
  start: string;
  end: string;
  days: number;
  pre: number | null;
  during: number;
  post: number | null;
  uplift: number | null;
  status: EffectStatus;
}

/**
 * 캠페인(콘텐츠 × 채널) 일평균 전후 비교. 캠페인 길이를 L 일이라 하면
 * 직전 = 시작 전 L 일, 기간 = 시작~종료, 종료 후 = 종료 다음 L 일(기준일까지 다 지났을 때만).
 * 상승률 = 기간 일평균 ÷ 직전 일평균 − 1. 직전 구간이 공개일·데이터 시작일보다 앞이면 insufficient, 아직 안 끝났으면 running.
 * 시작 전인 캠페인은 뺀다. 종료일 최근 순.
 */
export function campaignEffects(rows: readonly FactRow[], campaigns: readonly CampaignInfo[], contents: readonly Content[], dataStart: string, asOf: string): CampaignEffect[] {
  const byId = new Map(contents.map((c) => [c.id, c]));
  return campaigns
    .filter((c) => c.start <= asOf)
    .map((c): CampaignEffect => {
      const days = daysBetween(c.start, c.end) + 1;
      const series = rows.filter((r) => r.contentId === c.contentId && r.channelId === c.channelId);
      const avg = (from: string, to: string) => sumBetween(series, from, to) / (daysBetween(from, to) + 1);
      const base = { campaignId: c.id, contentId: c.contentId, name: byId.get(c.contentId)?.name ?? c.contentId, channelId: c.channelId, kind: c.kind, start: c.start, end: c.end, days };
      if (c.end > asOf) return { ...base, pre: null, during: avg(c.start, asOf), post: null, uplift: null, status: 'running' };
      const preFrom = addDays(c.start, -days);
      const release = byId.get(c.contentId)?.releaseDate ?? c.start;
      const postTo = addDays(c.end, days);
      const post = postTo <= asOf ? avg(addDays(c.end, 1), postTo) : null;
      const during = avg(c.start, c.end);
      if (preFrom < release || preFrom < dataStart) return { ...base, pre: null, during, post, uplift: null, status: 'insufficient' };
      const pre = avg(preFrom, addDays(c.start, -1));
      return { ...base, pre, during, post, uplift: pre > 0 ? during / pre - 1 : null, status: 'ok' };
    })
    .sort((a, b) => b.end.localeCompare(a.end) || a.campaignId.localeCompare(b.campaignId));
}

/** 이상치 날짜 기준 |z|. 이 데모에서 정한 값이며 통계적 표준이 아니다. */
export const ANOMALY_Z = 2.5;
/** 이상치를 찾을 최소 일수. 이 데모에서 정한 값. */
export const MIN_ANOMALY_DAYS = 7;
/** 인사이트로 보일 최소 순위 변동(칸). 이 데모에서 정한 값. */
export const RANK_SHIFT_MIN = 3;

export interface Anomaly { date: string; amount: number; z: number; direction: 'up' | 'down' }

/** 일별 금액에서 |z| ≥ ANOMALY_Z 인 날(모집단 표준편차). 날이 MIN_ANOMALY_DAYS 보다 적거나 표준편차가 0 이면 없음. |z| 큰 순, 같으면 날짜순. */
export function anomalies(daily: readonly { date: string; amount: number }[]): Anomaly[] {
  if (daily.length < MIN_ANOMALY_DAYS) return [];
  const mean = daily.reduce((s, d) => s + d.amount, 0) / daily.length;
  const sd = Math.sqrt(daily.reduce((s, d) => s + (d.amount - mean) ** 2, 0) / daily.length);
  if (sd === 0) return [];
  return daily
    .map((d) => ({ date: d.date, amount: d.amount, z: (d.amount - mean) / sd }))
    .filter((d) => Math.abs(d.z) >= ANOMALY_Z)
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z) || a.date.localeCompare(b.date))
    .map((d) => ({ ...d, direction: d.z > 0 ? ('up' as const) : ('down' as const) }));
}

export interface RankShift { contentId: string; name: string; rank: number; prevRank: number; delta: number }

/** 직전 순위가 있고 RANK_SHIFT_MIN 칸 이상 움직인 콘텐츠. delta = 직전 − 현재(양수 = 상승). |delta| 큰 순, 같으면 현재 순위순. */
export function rankShifts(ranks: readonly RankRow[]): RankShift[] {
  return ranks
    .filter((r): r is RankRow & { prevRank: number } => r.prevRank !== null && Math.abs(r.prevRank - r.rank) >= RANK_SHIFT_MIN)
    .map((r) => ({ contentId: r.contentId, name: r.name, rank: r.rank, prevRank: r.prevRank, delta: r.prevRank - r.rank }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.rank - b.rank);
}

export type InsightCard =
  | { kind: 'leader'; contentId: string; name: string; share: number }
  | ({ kind: 'anomaly' } & Anomaly)
  | ({ kind: 'rank-shift' } & RankShift);

/** 개요 탭 카드: 1위 콘텐츠, 이상치 날짜(최대 2), 순위 변동(최대 2) 순서. 규칙으로만 만든다(모델 호출 없음). */
export function overviewInsights(ranks: readonly RankRow[], daily: readonly { date: string; amount: number }[]): InsightCard[] {
  const cards: InsightCard[] = [];
  if (ranks[0]) cards.push({ kind: 'leader', contentId: ranks[0].contentId, name: ranks[0].name, share: ranks[0].share });
  for (const a of anomalies(daily).slice(0, 2)) cards.push({ kind: 'anomaly', ...a });
  for (const s of rankShifts(ranks).slice(0, 2)) cards.push({ kind: 'rank-shift', ...s });
  return cards;
}

/** 필터 조건(콘텐츠 단위 조건 + 채널)에 맞는 캠페인. */
export function campaignsMatching(catalog: Catalog, sel: Selection, idx: DimIndex): CampaignInfo[] {
  const allowed = allowedContents(catalog, sel, idx);
  const channels = sel.channels.length > 0 ? new Set(sel.channels) : null;
  return catalog.campaigns.filter((c) => (!allowed || allowed.has(c.contentId)) && (!channels || channels.has(c.channelId)));
}
