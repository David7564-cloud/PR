import { describe, expect, it } from 'vitest';
import { toCsv } from '@shared/demo-kit/csv';
import { channelShare, computeKpi, dailyTotals, daysInMonth, matchesSearch, prevMonth, ranking, RANKING_CSV_COLUMNS } from '../analytics';
import { CATALOG, row } from './helpers';

const ROWS = [
  row('2026-05-01', 'ttl-001', 'mkt-1', 100),
  row('2026-05-02', 'ttl-001', 'mkt-1', 50),
  row('2026-06-01', 'ttl-001', 'mkt-1', 200),
  row('2026-06-01', 'ttl-002', 'mkt-2', 100),
  row('2026-06-02', 'ttl-001', 'mkt-1', 150, 3),
  row('2026-06-02', 'ttl-002', 'mkt-2', 50, 2),
];

describe('computeKpi', () => {
  it('기간 합계·전일 대비·전월 대비(월 누적 같은 날짜 구간)', () => {
    expect(computeKpi(ROWS, '2026-06-02', 7)).toEqual({
      total: 500,
      day: { value: 200, prev: 300, change: -1 / 3 },
      month: { value: 500, prev: 150, change: 500 / 150 - 1, days: 2 },
    });
  });
  it('달력 계산: 지난달이 짧으면 말일까지', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(prevMonth('2026-01')).toBe('2025-12');
    const k = computeKpi([row('2026-02-28', 'ttl-001', 'mkt-1', 10), row('2026-03-31', 'ttl-001', 'mkt-1', 30)], '2026-03-31', 7);
    expect(k.month).toEqual({ value: 30, prev: 10, change: 2, days: 31 });
  });
});

describe('dailyTotals·channelShare', () => {
  it('행이 없는 날은 0', () => {
    expect(dailyTotals(ROWS, '2026-05-31', '2026-06-02')).toEqual([
      { label: '05-31', value: 0 },
      { label: '06-01', value: 300 },
      { label: '06-02', value: 200 },
    ]);
  });
  it('14일 이하는 하루 구간', () => {
    expect(channelShare(ROWS, CATALOG.channels, '2026-06-01', '2026-06-02')).toEqual({
      categories: ['06-01', '06-02'],
      series: [
        { key: 'mkt-1', label: 'Orbit Channel (Demo)', values: [200, 150] },
        { key: 'mkt-2', label: 'Vela Hub (Demo)', values: [100, 50] },
      ],
    });
  });
  it('그보다 길면 7일 구간, 합계 0 인 채널은 뺀다', () => {
    expect(channelShare(ROWS, CATALOG.channels, '2026-05-01', '2026-06-02')).toEqual({
      categories: ['05-01', '05-08', '05-15', '05-22', '05-29'],
      series: [
        { key: 'mkt-1', label: 'Orbit Channel (Demo)', values: [150, 0, 0, 0, 350] },
        { key: 'mkt-2', label: 'Vela Hub (Demo)', values: [0, 0, 0, 0, 150] },
      ],
    });
    expect(channelShare(ROWS.filter((r) => r.channelId === 'mkt-1'), CATALOG.channels, '2026-06-01', '2026-06-02').series.map((s) => s.key)).toEqual(['mkt-1']);
  });
});

describe('ranking', () => {
  it('금액순 순위·점유율·수량, 직전 기간이 없으면 change null', () => {
    expect(ranking(ROWS, CATALOG.contents, '2026-06-01', '2026-06-02')).toEqual([
      { rank: 1, contentId: 'ttl-001', name: 'Project Tide 01', partner: 'Studio Iris-01', type: 'Game', amount: 350, units: 4, share: 0.7, change: null },
      { rank: 2, contentId: 'ttl-002', name: 'Project Ember 02', partner: 'Studio Rook-02', type: 'Music', amount: 150, units: 3, share: 0.3, change: null },
    ]);
  });
  it('직전 같은 길이 기간 대비와 CSV', () => {
    const r = ranking(ROWS, CATALOG.contents, '2026-06-02', '2026-06-02');
    expect(r.map((x) => [x.contentId, x.amount, x.change])).toEqual([
      ['ttl-001', 150, -0.25],
      ['ttl-002', 50, -0.5],
    ]);
    expect(toCsv(r, RANKING_CSV_COLUMNS).split('\r\n').slice(0, 2)).toEqual([
      'rank,content_id,content_name,partner,type,amount_virtual,units,share_pct,change_pct',
      '1,ttl-001,Project Tide 01,Studio Iris-01,Game,150,3,75,-25',
    ]);
  });
  it('matchesSearch: 이름·파트너·id, 대소문자 무시', () => {
    const r = ranking(ROWS, CATALOG.contents, '2026-06-01', '2026-06-02');
    expect(matchesSearch(r[0], 'tide')).toBe(true);
    expect(matchesSearch(r[1], 'ROOK')).toBe(true);
    expect(matchesSearch(r[1], 'Ttl-002')).toBe(true);
    expect(matchesSearch(r[0], 'zzz')).toBe(false);
    expect(matchesSearch(r[0], '  ')).toBe(true);
  });
});
