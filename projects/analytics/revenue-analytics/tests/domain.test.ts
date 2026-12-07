import { describe, expect, it } from 'vitest';
import {
  dayKey, emptyCounts, isIsoDate, makeIngest, maxDate, pctChange, qualityIssues, rowKey, sumBetween,
} from '../domain';
import { row } from './helpers';

describe('기본 규칙', () => {
  it('isIsoDate: 실제로 있는 YYYY-MM-DD 만 참', () => {
    expect(isIsoDate('2026-06-30')).toBe(true);
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-6-30')).toBe(false);
    expect(isIsoDate('n/a')).toBe(false);
  });
  it('rowKey·dayKey·maxDate', () => {
    expect(rowKey(row('2026-06-01', 'ttl-001', 'ch-dom', 5))).toBe('2026-06-01|ttl-001|ch-dom|pm-card');
    expect(dayKey(row('2026-06-01', 'ttl-001', 'ch-dom', 5))).toBe('2026-06-01|ttl-001|ch-dom');
    expect(maxDate([row('2026-06-02', 'a', 'b', 1), row('2026-06-09', 'a', 'b', 1), row('2026-06-03', 'a', 'b', 1)])).toBe('2026-06-09');
    expect(maxDate([])).toBeNull();
  });
  it('pctChange: 이전 값이 0 이하면 null', () => {
    expect(pctChange(150, 100)).toBe(0.5);
    expect(pctChange(50, 100)).toBe(-0.5);
    expect(pctChange(10, 0)).toBeNull();
  });
});

describe('합계', () => {
  const rows = [row('2026-06-01', 'ttl-001', 'ch-dom', 10), row('2026-06-01', 'ttl-002', 'ch-intl', 20), row('2026-06-02', 'ttl-001', 'ch-intl', 30)];
  it('sumBetween 은 양 끝 날짜를 포함한다', () => {
    expect(sumBetween(rows, '2026-06-01', '2026-06-01')).toBe(30);
    expect(sumBetween(rows, '2026-06-01', '2026-06-02')).toBe(60);
  });
});

describe('적재 이력', () => {
  it('makeIngest: 소문자 id, 날짜 범위, 건수', () => {
    const counts = { ...emptyCounts(), duplicate: 2, existing: 5 };
    const log = makeIngest(3, '2026-07-01T00:00:00.000Z', 'upload', 'a.csv', [row('2026-06-25', 'a', 'b', 1), row('2026-06-24', 'a', 'b', 1)], counts);
    expect(log).toEqual({ id: 'ing-003', at: '2026-07-01T00:00:00.000Z', source: 'upload', fileName: 'a.csv', from: '2026-06-24', to: '2026-06-25', added: 2, counts });
    expect(makeIngest(1, 'x', 'auto', null, [], emptyCounts())).toMatchObject({ from: null, to: null, added: 0 });
    expect(qualityIssues(counts)).toBe(2);
  });
});
