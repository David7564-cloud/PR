import type { ChartPoint } from '@shared/components/charts';
import { addDays } from '@synthetic/world';
import { computeKpis, type Kpis } from './aggregate';
import { dailyTotals, ranking, type RankRow } from './analytics';
import { pctChange, sumBetween, type Catalog, type FactRow } from './domain';
import { campaignEffects, newContent, TIERS, type CampaignEffect, type Tier } from './insights';

/** 주간 리포트의 신규 콘텐츠 누적 기간(공개 후 일수). */
export const REPORT_NEW_WINDOW = 14;
/** 주간 리포트에 넣는 캠페인: 기준일까지 최근 이 일수 안에 끝난 측정 완료 캠페인. */
export const REPORT_CAMPAIGN_DAYS = 28;

export interface ChannelSlice { id: string; amount: number; share: number }
export interface WeeklyReport {
  asOf: string;
  from: string;
  to: string;
  total: number;
  prevTotal: number;
  change: number | null;
  kpis: Kpis;
  days: ChartPoint[];
  top: RankRow[];
  channels: ChannelSlice[];
  tiers: Record<Tier, number>;
  campaigns: CampaignEffect[];
}

/** 기준일까지 7일(필터 없이 전체) 요약. 직전 주 = 그 앞 7일. */
export function weeklyReport(rows: readonly FactRow[], catalog: Catalog, asOf: string): WeeklyReport {
  const from = addDays(asOf, -6);
  const total = sumBetween(rows, from, asOf);
  const prevTotal = sumBetween(rows, addDays(asOf, -13), addDays(asOf, -7));
  const channels = catalog.channels.map((ch) => {
    const amount = sumBetween(rows.filter((r) => r.channelId === ch.id), from, asOf);
    return { id: ch.id, amount, share: total > 0 ? amount / total : 0 };
  });
  const tiers = Object.fromEntries(TIERS.map((t) => [t, 0])) as Record<Tier, number>;
  for (const n of newContent(rows, catalog.contents, asOf, REPORT_NEW_WINDOW)) tiers[n.tier] += 1;
  const since = addDays(asOf, -(REPORT_CAMPAIGN_DAYS - 1));
  const campaigns = campaignEffects(rows, catalog.campaigns, catalog.contents, catalog.dataStart, asOf).filter((e) => e.status === 'ok' && e.end >= since);
  return {
    asOf,
    from,
    to: asOf,
    total,
    prevTotal,
    change: pctChange(total, prevTotal),
    kpis: computeKpis(rows, from, asOf),
    days: dailyTotals(rows, from, asOf),
    top: ranking(rows, catalog.contents, from, asOf).slice(0, 5),
    channels,
    tiers,
    campaigns,
  };
}
