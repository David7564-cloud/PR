import { describe, expect, it } from 'vitest';
import { dimIndex } from '../aggregate';
import { countryGenre, crossTab, OTHER, topWithOther, WEEK_ORDER, weekdayOf, weekdayPattern } from '../patterns';
import { CATALOG, row } from './helpers';

describe('요일 패턴', () => {
  it('2026-06-22 은 월요일, 순서는 월~일', () => {
    expect(weekdayOf('2026-06-22')).toBe(1);
    expect(weekdayOf('2026-06-28')).toBe(0);
    expect(WEEK_ORDER).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });
  it('요일별 일평균은 기간 안 그 요일 수로 나눈다(행이 없는 날 포함)', () => {
    const rows = [row('2026-06-22', 'ttl-001', 'ch-dom', 100), row('2026-06-29', 'ttl-001', 'ch-dom', 300), row('2026-06-23', 'ttl-001', 'ch-dom', 50)];
    const p = weekdayPattern(rows, '2026-06-22', '2026-06-29');
    expect(p.map((x) => x.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(p[0]).toEqual({ weekday: 1, avg: 200, days: 2 });
    expect(p[1]).toEqual({ weekday: 2, avg: 50, days: 1 });
    expect(p[6]).toEqual({ weekday: 0, avg: 0, days: 1 });
  });
});

describe('교차표·상위 N', () => {
  it('국가 × 장르 금액', () => {
    const rows = [row('2026-06-01', 'ttl-001', 'ch-dom', 100), row('2026-06-02', 'ttl-002', 'ch-intl', 60), row('2026-06-02', 'ttl-001', 'ch-intl', 5)];
    expect(countryGenre(rows, dimIndex(CATALOG), ['KR', 'JP'], ['Game', 'Music'])).toEqual({ rows: ['KR', 'JP'], cols: ['Game', 'Music'], values: [[105, 0], [0, 60]] });
    expect(crossTab(rows, (r) => r.channelId, (r) => r.contentId, ['ch-dom'], ['ttl-001']).values).toEqual([[100]]);
  });
  it('상위 n 과 나머지 합(나머지가 0 이면 붙이지 않음)', () => {
    const sums = new Map([['a', 10], ['b', 30], ['c', 50], ['d', 10], ['e', 0]]);
    expect(topWithOther(sums, 2)).toEqual([{ key: 'c', value: 50 }, { key: 'b', value: 30 }, { key: OTHER, value: 20 }]);
    expect(topWithOther(sums, 5).map((x) => x.key)).toEqual(['c', 'b', 'a', 'd']);
  });
});

describe('topWithOther 경계', () => {
  it('실제 키가 "other" 여도 "그 외" 조각과 겹치지 않는다', () => {
    const out = topWithOther(new Map([['other', 50], ['a', 30], ['b', 20]]), 2);
    expect(out.map((x) => x.key)).toEqual(['other', 'a', OTHER]);
    expect(new Set(out.map((x) => x.key)).size).toBe(3);
    expect(OTHER).not.toBe('other');
  });
  it('n 이 1 보다 작으면 1 로 본다', () => {
    const sums = new Map([['a', 30], ['b', 20]]);
    expect(topWithOther(sums, 0)).toEqual([{ key: 'a', value: 30 }, { key: OTHER, value: 20 }]);
    expect(topWithOther(sums, -3)).toEqual([{ key: 'a', value: 30 }, { key: OTHER, value: 20 }]);
  });
});
