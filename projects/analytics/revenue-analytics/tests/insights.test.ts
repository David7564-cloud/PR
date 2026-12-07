import { describe, expect, it } from 'vitest';
import { dimIndex } from '../aggregate';
import type { RankRow } from '../analytics';
import { emptySelection } from '../domain';
import { anomalies, benchmarkDaily, campaignEffects, campaignsMatching, median, newContent, overviewInsights, rankShifts, tierFor } from '../insights';
import { CATALOG, june, row } from './helpers';

describe('출발 지수(자체 정의 규칙)', () => {
  // ttl-001: 06-03~06-30 매일 20, ttl-002: 06-10(공개일)~06-23 매일 30
  const ROWS = [...june(3, 30).map((d) => row(d, 'ttl-001', 'ch-dom', 20)), ...june(10, 23).map((d) => row(d, 'ttl-002', 'ch-dom', 30))];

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
  // cmp-001: ttl-001 × ch-dom, 06-11~06-15(5일). 직전 06-06~06-10 = 100, 기간 = 150, 종료 후 06-16~06-20 = 120
  const ROWS = [
    ...june(6, 10).map((d) => row(d, 'ttl-001', 'ch-dom', 100)),
    ...june(11, 15).map((d) => row(d, 'ttl-001', 'ch-dom', 150)),
    ...june(16, 20).map((d) => row(d, 'ttl-001', 'ch-dom', 120)),
  ];
  const effects = (asOf: string, contents = CATALOG.contents) => campaignEffects(ROWS, CATALOG.campaigns, contents, CATALOG.dataStart, asOf);

  it('측정 완료: 상승률 = 기간 일평균 ÷ 직전 일평균 − 1', () => {
    expect(effects('2026-06-30')).toEqual([
      { campaignId: 'cmp-001', contentId: 'ttl-001', name: 'Project Tide 01', channelId: 'ch-dom', kind: 'coupon', start: '2026-06-11', end: '2026-06-15', days: 5, pre: 100, during: 150, post: 120, uplift: 0.5, status: 'ok' },
    ]);
    expect(effects('2026-06-17')[0]).toMatchObject({ status: 'ok', uplift: 0.5, post: null });
  });
  it('진행 중·직전 데이터 부족·시작 전', () => {
    expect(effects('2026-06-13')[0]).toMatchObject({ status: 'running', during: 150, pre: null, uplift: null });
    const late = CATALOG.contents.map((c) => (c.id === 'ttl-001' ? { ...c, releaseDate: '2026-06-08' } : c));
    expect(effects('2026-06-30', late)[0]).toMatchObject({ status: 'insufficient', pre: null, during: 150, post: 120, uplift: null });
    expect(effects('2026-06-05')).toEqual([]);
  });
});

const rr = (rank: number, prevRank: number | null, contentId: string, share = 0.1): RankRow => ({
  rank, prevRank, contentId, name: `Name ${contentId}`, partner: '', partnerId: '', type: 'Game', amount: 100, units: 1, buyers: 1, share, change: null,
});
const days = (amounts: number[]) => amounts.map((amount, i) => ({ date: `2026-06-${String(i + 1).padStart(2, '0')}`, amount }));

describe('anomalies', () => {
  it('|z| ≥ 2.5 인 날(모집단 표준편차), |z| 큰 순', () => {
    const a = anomalies(days([100, 100, 100, 100, 100, 100, 100, 100, 100, 1000]));
    expect(a).toEqual([{ date: '2026-06-10', amount: 1000, z: 3, direction: 'up' }]);
  });
  it('날이 7일보다 적거나 값이 모두 같으면 없음', () => {
    expect(anomalies(days([1, 1, 1, 1, 1, 100]))).toEqual([]);
    expect(anomalies(days([5, 5, 5, 5, 5, 5, 5, 5]))).toEqual([]);
  });
});

describe('rankShifts·overviewInsights', () => {
  it('직전 순위가 있고 3칸 이상 움직인 콘텐츠, 변동 큰 순', () => {
    const s = rankShifts([rr(1, 1, 'a'), rr(2, 6, 'b'), rr(3, null, 'c'), rr(4, 1, 'd'), rr(5, 3, 'e')]);
    expect(s.map((x) => [x.contentId, x.delta])).toEqual([
      ['b', 4],
      ['d', -3],
    ]);
  });
  it('카드 순서: 1위, 이상치 날짜(최대 2), 순위 변동(최대 2)', () => {
    const cards = overviewInsights([rr(1, 5, 'a', 0.4), rr(2, 1, 'b')], days([100, 100, 100, 100, 100, 100, 100, 100, 100, 1000]));
    expect(cards.map((c) => c.kind)).toEqual(['leader', 'anomaly', 'rank-shift']);
    expect(cards[0]).toEqual({ kind: 'leader', contentId: 'a', name: 'Name a', share: 0.4 });
    expect(overviewInsights([], [])).toEqual([]);
  });
});

describe('campaignsMatching', () => {
  it('콘텐츠 조건과 채널 조건을 모두 따른다', () => {
    const idx = dimIndex(CATALOG);
    const ids = (patch: Partial<ReturnType<typeof emptySelection>>) => campaignsMatching(CATALOG, { ...emptySelection(), ...patch }, idx).map((c) => c.id);
    expect(ids({})).toEqual(['cmp-001']);
    expect(ids({ partners: ['ptn-002'] })).toEqual([]);
    expect(ids({ channels: ['ch-dom'] })).toEqual(['cmp-001']);
    expect(ids({ channels: ['ch-intl'] })).toEqual([]);
  });
});

describe('엔진 규칙 고정(변이 시험에서 발견)', () => {
  it('z 가 정확히 2.5 인 날도 이상치다(경계 포함)', () => {
    // 29일 중 4일 30, 나머지 0: 높은 날 z 가 부동소수점에서도 정확히 2.5
    const a = anomalies(days([...Array(4).fill(30), ...Array(25).fill(0)]));
    expect(a.map((x) => x.z)).toEqual([2.5, 2.5, 2.5, 2.5]);
  });
  it('아래로 벗어난 날도 이상치다(절댓값 비교)', () => {
    const a = anomalies(days([...Array(12).fill(100), 0]));
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ date: '2026-06-13', amount: 0, direction: 'down' });
  });
  it('정렬은 |z| 큰 순: 위쪽 z 가 더 작아도 아래쪽 이상치가 먼저', () => {
    // 21일 0, 22일 180: z 는 약 -3.6 과 +3.0. z 순이면 22일이 먼저
    const a = anomalies(days([...Array(20).fill(100), 0, 180]));
    expect(a.map((x) => x.date)).toEqual(['2026-06-21', '2026-06-22']);
  });
  it('순위 변동 폭이 같으면 현재 순위순', () => {
    expect(rankShifts([rr(1, 5, 'a'), rr(2, 6, 'b')]).map((s) => s.contentId)).toEqual(['a', 'b']);
  });
  it('개요 카드: 이상치 최대 2개, 순위 변동 최대 2개', () => {
    const cards = overviewInsights([rr(1, 5, 'a'), rr(2, 6, 'b'), rr(3, 7, 'c')], days([...Array(3).fill(100), ...Array(27).fill(0)]));
    expect(cards.filter((c) => c.kind === 'anomaly')).toHaveLength(2);
    expect(cards.filter((c) => c.kind === 'rank-shift')).toHaveLength(2);
  });
});
