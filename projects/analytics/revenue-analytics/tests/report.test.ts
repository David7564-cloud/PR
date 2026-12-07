import { describe, expect, it } from 'vitest';
import { weeklyReport } from '../report';
import { CATALOG, june, row } from './helpers';

// ttl-001 × ch-dom: 06-17~06-30 매일 100, ttl-002 × ch-intl: 06-24~06-30 매일 50
const ROWS = [...june(17, 30).map((d) => row(d, 'ttl-001', 'ch-dom', 100)), ...june(24, 30).map((d) => row(d, 'ttl-002', 'ch-intl', 50))];

describe('weeklyReport', () => {
  it('최근 7일 합계·직전 주 대비·일별·상위·채널 비중', () => {
    const r = weeklyReport(ROWS, CATALOG, '2026-06-30');
    expect(r).toMatchObject({ asOf: '2026-06-30', from: '2026-06-24', to: '2026-06-30', total: 1050, prevTotal: 700, change: 0.5 });
    expect(r.days).toHaveLength(7);
    expect(r.days.every((d) => d.value === 150)).toBe(true);
    expect(r.top.map((t) => [t.contentId, t.amount])).toEqual([
      ['ttl-001', 700],
      ['ttl-002', 350],
    ]);
    expect(r.channels.map((c) => [c.id, c.amount])).toEqual([
      ['ch-dom', 700],
      ['ch-intl', 350],
    ]);
    expect(r.channels.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1);
    expect(r.kpis).toEqual({ total: 1050, days: 7, dailyAvg: 150, peak: { date: '2026-06-24', amount: 150 }, buyers: 14, arppu: 75 });
  });
  it('신규 콘텐츠 구간 개수와 최근 4주 안에 끝난 측정 완료 캠페인', () => {
    const r = weeklyReport(ROWS, CATALOG, '2026-06-30');
    expect(r.tiers).toEqual({ fast: 0, steady: 0, slow: 1, pending: 0 });
    expect(r.campaigns.map((c) => [c.campaignId, c.status])).toEqual([['cmp-001', 'ok']]);
    expect(weeklyReport(ROWS, CATALOG, '2026-07-31').campaigns).toEqual([]);
  });
});
