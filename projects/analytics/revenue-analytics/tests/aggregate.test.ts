import { describe, expect, it } from 'vitest';
import {
  aggregate, aggregateBy, allowedContents, bucketKey, bucketKeys, computeKpis, dimIndex, presetRange,
  prevBucketKey, previousAmounts, resolveRange, selectRows, splitDimension, sumBy, topContents,
} from '../aggregate';
import { emptySelection } from '../domain';
import { initialState } from '../generator';
import { worldFor } from '../state';
import { CATALOG, row } from './helpers';

const ROWS = [
  row('2026-05-31', 'ttl-001', 'ch-dom', 40),
  row('2026-06-01', 'ttl-001', 'ch-dom', 100, 4),
  row('2026-06-01', 'ttl-002', 'ch-intl', 60, 2, 'pm-wallet', 1, 10),
  row('2026-06-02', 'ttl-001', 'ch-intl', 100, 2),
  row('2026-07-01', 'ttl-002', 'ch-dom', 30),
];
const IDX = dimIndex(CATALOG);
const sel = (patch: Partial<ReturnType<typeof emptySelection>>) => ({ ...emptySelection(), ...patch });

describe('기간', () => {
  it('프리셋은 기준일에서 거꾸로 센다(1일·1주·1개월·올해·1년)', () => {
    const r = (p: Parameters<typeof presetRange>[0]) => presetRange(p, '2026-06-23', '2024-07-01');
    expect(r('1d')).toEqual({ from: '2026-06-23', to: '2026-06-23' });
    expect(r('1w')).toEqual({ from: '2026-06-17', to: '2026-06-23' });
    expect(r('1m')).toEqual({ from: '2026-05-25', to: '2026-06-23' });
    expect(r('ytd')).toEqual({ from: '2026-01-01', to: '2026-06-23' });
    expect(r('1y')).toEqual({ from: '2025-06-24', to: '2026-06-23' });
  });
  it('시작은 데이터 시작일보다 앞서지 않는다', () => {
    expect(presetRange('1m', '2026-06-23', '2026-06-20')).toEqual({ from: '2026-06-20', to: '2026-06-23' });
  });
  it('직접 고른 기간: 범위 안으로 자르고, 순서가 바뀌면 맞바꾸고, 비었으면 기본 프리셋', () => {
    const r = (from: string, to: string) => resolveRange('custom', from, to, '2026-06-23', '2024-07-01');
    expect(r('2026-06-01', '2026-06-10')).toEqual({ from: '2026-06-01', to: '2026-06-10' });
    expect(r('2026-06-10', '2026-06-01')).toEqual({ from: '2026-06-01', to: '2026-06-10' });
    expect(r('2020-01-01', '2030-01-01')).toEqual({ from: '2024-07-01', to: '2026-06-23' });
    expect(r('', '')).toEqual({ from: '2026-05-25', to: '2026-06-23' });
    expect(resolveRange('1w', '2026-01-01', '2026-01-02', '2026-06-23', '2024-07-01')).toEqual({ from: '2026-06-17', to: '2026-06-23' });
  });
});

describe('조건', () => {
  it('콘텐츠 단위 조건(파트너·콘텐츠·장르·국가·담당자)은 모두 만족해야 하고, 없으면 null', () => {
    expect(allowedContents(CATALOG, sel({ partners: ['ptn-002'] }), IDX)).toEqual(new Set(['ttl-002']));
    expect(allowedContents(CATALOG, sel({ countries: ['KR'] }), IDX)).toEqual(new Set(['ttl-001']));
    expect(allowedContents(CATALOG, sel({ managers: ['mgr-1'], genres: ['Music'] }), IDX)).toEqual(new Set());
    expect(allowedContents(CATALOG, sel({}), IDX)).toBeNull();
    expect(allowedContents(CATALOG, sel({ channels: ['ch-dom'] }), IDX)).toBeNull();
  });
  it('selectRows: 허용 콘텐츠와 채널로 거른다', () => {
    expect(selectRows(ROWS, null, ['ch-intl']).map((r) => r.amount)).toEqual([60, 100]);
    expect(selectRows(ROWS, new Set(['ttl-002']), []).map((r) => r.amount)).toEqual([60, 30]);
    expect(selectRows(ROWS, null, [])).toBe(ROWS);
  });
  it('splitDimension: 값을 2개 이상 고른 첫 차원(차원 순서), 없으면 null', () => {
    expect(splitDimension(sel({ channels: ['ch-dom', 'ch-intl'], contents: ['ttl-001', 'ttl-002'] }))).toBe('contents');
    expect(splitDimension(sel({ partners: ['ptn-001'] }))).toBeNull();
  });
});

describe('묶음', () => {
  it('묶음 키와 바로 앞 묶음', () => {
    expect(bucketKey('2026-06-01', 'quarter')).toBe('2026 Q2');
    expect(bucketKey('2026-01-15', 'quarter')).toBe('2026 Q1');
    expect(bucketKey('2026-01-15', 'month')).toBe('2026-01');
    expect(bucketKey('2026-01-15', 'year')).toBe('2026');
    expect(prevBucketKey('2026 Q1', 'quarter')).toBe('2025 Q4');
    expect(prevBucketKey('2026 Q3', 'quarter')).toBe('2026 Q2');
    expect(prevBucketKey('2026-01', 'month')).toBe('2025-12');
    expect(prevBucketKey('2026-03-01', 'day')).toBe('2026-02-28');
    expect(prevBucketKey('2026', 'year')).toBe('2025');
    expect(bucketKeys('2026-05-30', '2026-07-01', 'month')).toEqual(['2026-05', '2026-06', '2026-07']);
  });
  it('aggregate: 빈 날도 묶음으로, 금액·구매자·건수·취소·일수를 더한다', () => {
    expect(aggregate(ROWS, '2026-05-31', '2026-06-02', 'day')).toEqual([
      { key: '2026-05-31', label: '05-31', amount: 40, buyers: 1, units: 1, cancel: 0, days: 1 },
      { key: '2026-06-01', label: '06-01', amount: 160, buyers: 5, units: 6, cancel: 10, days: 1 },
      { key: '2026-06-02', label: '06-02', amount: 100, buyers: 2, units: 2, cancel: 0, days: 1 },
    ]);
    expect(aggregate(ROWS, '2026-05-31', '2026-06-02', 'month')).toEqual([
      { key: '2026-05', label: '2026-05', amount: 40, buyers: 1, units: 1, cancel: 0, days: 1 },
      { key: '2026-06', label: '2026-06', amount: 260, buyers: 7, units: 8, cancel: 10, days: 2 },
    ]);
  });
  it('previousAmounts: 기간 밖이어도 바로 앞 묶음 금액', () => {
    expect(previousAmounts(ROWS, aggregate(ROWS, '2026-06-01', '2026-06-02', 'day'), 'day')).toEqual([40, 160]);
  });
  it('aggregateBy: 묶음 × 차원 값별 금액', () => {
    expect(aggregateBy(ROWS, '2026-06-01', '2026-06-02', 'day', 'channels', ['ch-dom', 'ch-intl'], IDX)).toEqual([
      { key: 'ch-dom', values: [100, 0] },
      { key: 'ch-intl', values: [60, 100] },
    ]);
  });
});

describe('TOP·KPI', () => {
  it('topContents: 금액 내림차순, 같으면 id 순, n 개까지', () => {
    const june = ROWS.filter((r) => r.date.startsWith('2026-06'));
    expect(topContents(june)).toEqual([{ contentId: 'ttl-001', amount: 200 }, { contentId: 'ttl-002', amount: 60 }]);
    expect(topContents(june, 1)).toEqual([{ contentId: 'ttl-001', amount: 200 }]);
    expect(topContents([row('2026-06-01', 'ttl-002', 'ch-dom', 50), row('2026-06-01', 'ttl-001', 'ch-dom', 50)]).map((t) => t.contentId)).toEqual(['ttl-001', 'ttl-002']);
    expect(sumBy(ROWS, (r) => r.channelId)).toEqual(new Map([['ch-dom', 170], ['ch-intl', 160]]));
  });
  it('computeKpis: 총액·일수·일평균·최고 거래일·구매자·ARPPU', () => {
    expect(computeKpis(ROWS, '2026-06-01', '2026-06-02')).toEqual({ total: 260, days: 2, dailyAvg: 130, peak: { date: '2026-06-01', amount: 160 }, buyers: 7, arppu: 260 / 7 });
    const tie = computeKpis([row('2026-06-02', 'ttl-001', 'ch-dom', 50), row('2026-06-01', 'ttl-001', 'ch-dom', 50)], '2026-06-01', '2026-06-03');
    expect(tie.peak).toEqual({ date: '2026-06-01', amount: 50 });
    expect(tie.days).toBe(3);
    expect(computeKpis([], '2026-06-01', '2026-06-01')).toEqual({ total: 0, days: 1, dailyAvg: 0, peak: null, buyers: 0, arppu: null });
  });
});

describe('속도', () => {
  it('2년치 행(약 4만)으로 조건·1년 일 단위 묶음·직전 묶음·KPI 를 200ms 안에 계산한다', () => {
    const rows = initialState(worldFor(42, 'normal'), '2026-07-01T09:00:00.000Z').rows;
    const start = performance.now();
    const picked = selectRows(rows, allowedContents(CATALOG, sel({ countries: ['KR', 'JP'] }), IDX), ['ch-dom']);
    const buckets = aggregate(picked, '2025-06-24', '2026-06-23', 'day');
    previousAmounts(picked, buckets, 'day');
    computeKpis(picked, '2025-06-24', '2026-06-23');
    expect(performance.now() - start).toBeLessThan(200);
  }, 30_000);
});

describe('엔진 규칙 고정(변이 시험에서 발견)', () => {
  it('직전 묶음은 잘리지 않은 전체: 06-05~06-30 월 단위의 직전 값은 5월 30일 행도 센다', () => {
    const rows = [row('2026-05-30', 'ttl-001', 'ch-dom', 7), row('2026-06-10', 'ttl-001', 'ch-dom', 5)];
    const buckets = aggregate(rows, '2026-06-05', '2026-06-30', 'month');
    expect(previousAmounts(rows, buckets, 'month')).toEqual([7]);
  });
  it('분기 키는 3개월 단위: 4월 1일은 Q2, 3월 31일은 Q1', () => {
    expect(bucketKey('2026-04-01', 'quarter')).toBe('2026 Q2');
    expect(bucketKey('2026-03-31', 'quarter')).toBe('2026 Q1');
  });
  it('일평균 분모는 기간 일수(거래 없는 날 포함)', () => {
    expect(computeKpis([row('2026-06-01', 'ttl-001', 'ch-dom', 90)], '2026-06-01', '2026-06-03').dailyAvg).toBe(30);
  });
});

describe('기간이 거꾸로이거나 기준일이 이상할 때', () => {
  it('거꾸로 된 기간의 일평균은 0(NaN 이 아니다)', () => {
    const k = computeKpis([row('2026-06-05', 'ttl-001', 'ch-dom', 90)], '2026-06-10', '2026-06-01');
    expect(k.dailyAvg).toBe(0);
    expect(k.total).toBe(0);
    // 하루 어긋난 기간은 일수가 0 이라 0 ÷ 0 이 된다
    expect(computeKpis([], '2026-06-02', '2026-06-01').dailyAvg).toBe(0);
  });
  it('기준일이 데이터 시작일보다 앞서도 시작이 끝을 넘지 않는다', () => {
    expect(presetRange('1m', '2026-06-01', '2026-06-20')).toEqual({ from: '2026-06-01', to: '2026-06-01' });
    expect(presetRange('ytd', '2026-06-01', '2026-06-20')).toEqual({ from: '2026-06-01', to: '2026-06-01' });
  });
  it('기준일이 유효한 날짜가 아니면 RangeError', () => {
    expect(() => presetRange('1m', '', '2026-04-02')).toThrow(RangeError);
    expect(() => presetRange('1m', '2026-02-30', '2026-04-02')).toThrow(RangeError);
    expect(() => resolveRange('1m', '', '', 'nope', '2026-04-02')).toThrow(RangeError);
  });
});
