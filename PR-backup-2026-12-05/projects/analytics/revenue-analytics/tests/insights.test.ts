import { describe, expect, it } from 'vitest';
import { ALL } from '../domain';
import { benchmarkDaily, campaignEffects, campaignsFor, median, newContent, tierFor } from '../insights';
import { CATALOG, june, row } from './helpers';

describe('출발 지수(자체 정의 규칙)', () => {
  // ttl-001: 06-03~06-30 매일 20, ttl-002: 06-10(공개일)~06-23 매일 30
  const ROWS = [...june(3, 30).map((d) => row(d, 'ttl-001', 'mkt-1', 20)), ...june(10, 23).map((d) => row(d, 'ttl-002', 'mkt-1', 30))];

  it('median·benchmarkDaily: 최근 28일 콘텐츠별 일평균의 중앙값', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBe(0);
    expect(benchmarkDaily(ROWS, '2026-06-30')).toBe(17.5);
  });
  it('tierFor 경계: 3 이상 fast, 1 이상 steady, 그 밖 slow, null 은 pending', () => {
    expect([tierFor(3), tierFor(2.99), tierFor(1), tierFor(0.99), tierFor(null)]).toEqual(['fast', 'steady', 'steady', 'slow', 'pending']);
  });
  it('공개 60일 이내만, n 일이 지나면 지수·구간, 아니면 pending', () => {
    expect(newContent(ROWS, CATALOG.contents, '2026-06-30', 14)).toEqual([
      { contentId: 'ttl-002', name: 'Project Ember 02', partner: 'Studio Rook-02', type: 'Music', releaseDate: '2026-06-10', elapsed: 21, cumulative: 420, dailyAvg: 30, index: 1.71, tier: 'steady' },
    ]);
    expect(newContent(ROWS, CATALOG.contents, '2026-06-30', 28)[0]).toMatchObject({ cumulative: 420, dailyAvg: null, index: null, tier: 'pending' });
    expect(newContent(ROWS, CATALOG.contents, '2026-06-09', 14)).toEqual([]);
  });
});

describe('프로모션 전후 효과', () => {
  // cmp-001: ttl-001 × mkt-1, 06-11~06-15(5일). 직전 06-06~06-10 = 100, 기간 = 150, 종료 후 06-16~06-20 = 120
  const ROWS = [
    ...june(6, 10).map((d) => row(d, 'ttl-001', 'mkt-1', 100)),
    ...june(11, 15).map((d) => row(d, 'ttl-001', 'mkt-1', 150)),
    ...june(16, 20).map((d) => row(d, 'ttl-001', 'mkt-1', 120)),
  ];
  const effects = (asOf: string, contents = CATALOG.contents) => campaignEffects(ROWS, CATALOG.campaigns, contents, CATALOG.dataStart, asOf);

  it('측정 완료: 상승률 = 기간 일평균 ÷ 직전 일평균 − 1', () => {
    expect(effects('2026-06-30')).toEqual([
      { campaignId: 'cmp-001', contentId: 'ttl-001', name: 'Project Tide 01', channelId: 'mkt-1', kind: 'coupon', start: '2026-06-11', end: '2026-06-15', days: 5, pre: 100, during: 150, post: 120, uplift: 0.5, status: 'ok' },
    ]);
    expect(effects('2026-06-17')[0]).toMatchObject({ status: 'ok', uplift: 0.5, post: null });
  });
  it('진행 중·직전 데이터 부족·시작 전', () => {
    expect(effects('2026-06-13')[0]).toMatchObject({ status: 'running', during: 150, pre: null, uplift: null });
    const late = CATALOG.contents.map((c) => (c.id === 'ttl-001' ? { ...c, releaseDate: '2026-06-08' } : c));
    expect(effects('2026-06-30', late)[0]).toMatchObject({ status: 'insufficient', pre: null, during: 150, post: 120, uplift: null });
    expect(effects('2026-06-05')).toEqual([]);
  });
  it('campaignsFor: 채널·유형 필터', () => {
    expect(campaignsFor(CATALOG, { channel: 'mkt-2', type: ALL })).toEqual([]);
    expect(campaignsFor(CATALOG, { channel: ALL, type: 'Game' })).toHaveLength(1);
    expect(campaignsFor(CATALOG, { channel: ALL, type: 'Music' })).toEqual([]);
  });
});
