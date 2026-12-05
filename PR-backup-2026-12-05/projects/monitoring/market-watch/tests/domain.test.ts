import { describe, expect, it } from 'vitest';
import { toCsv } from '@shared/demo-kit/csv';
import {
  attemptError, backoffMs, diffSnapshots, isJobId, previousDate, RISER_MIN, slotTime, SNAPSHOT_CSV_COLUMNS,
  type RankRow, type SnapshotRow,
} from '../domain';

const row = (rank: number, itemId: string): RankRow => ({ rank, itemId, name: `Name ${itemId}` });

describe('diffSnapshots', () => {
  it('신규 진입·급상승·이탈', () => {
    const prev = [row(1, 'a'), row(2, 'b'), row(3, 'c'), row(20, 'd'), row(30, 'e')];
    const curr = [row(1, 'b'), row(2, 'x'), row(3, 'e'), row(4, 'a'), row(25, 'd')];
    expect(diffSnapshots(prev, curr)).toEqual({
      hasPrev: true,
      newEntries: [{ itemId: 'x', name: 'Name x', rank: 2, prevRank: null, delta: null }],
      risers: [{ itemId: 'e', name: 'Name e', rank: 3, prevRank: 30, delta: 27 }],
      dropouts: [{ itemId: 'c', name: 'Name c', rank: null, prevRank: 3, delta: null }],
    });
  });
  it(`급상승은 ${RISER_MIN}계단 이상`, () => {
    expect(RISER_MIN).toBe(15);
    expect(diffSnapshots([row(16, 'a')], [row(1, 'a')]).risers).toHaveLength(1);
    expect(diffSnapshots([row(15, 'a')], [row(1, 'a')]).risers).toHaveLength(0);
  });
  it('급상승은 오른 폭이 큰 순, 이탈은 이전 순위 순', () => {
    const d = diffSnapshots([row(40, 'a'), row(50, 'b'), row(5, 'c'), row(6, 'd')], [row(1, 'b'), row(2, 'a')]);
    expect(d.risers.map((e) => [e.itemId, e.delta])).toEqual([
      ['b', 49],
      ['a', 38],
    ]);
    expect(d.dropouts.map((e) => e.itemId)).toEqual(['c', 'd']);
  });
  it('이전 스냅샷이 없으면 비교하지 않는다', () => {
    expect(diffSnapshots(null, [row(1, 'a')])).toEqual({ hasPrev: false, newEntries: [], risers: [], dropouts: [] });
  });
});

describe('previousDate', () => {
  it('주어진 날짜보다 앞선 가장 늦은 수집일(순서 무관)', () => {
    const dates = ['2026-06-29', '2026-06-27', '2026-06-30'];
    expect(previousDate(dates, '2026-06-30')).toBe('2026-06-29');
    expect(previousDate(dates, '2026-06-29')).toBe('2026-06-27');
    expect(previousDate(dates, '2026-06-27')).toBeNull();
  });
});

describe('작업 규칙', () => {
  it('작업 id·예정 시각·백오프', () => {
    expect(isJobId('rank-collect')).toBe(true);
    expect(isJobId('nope')).toBe(false);
    expect(slotTime('2026-06-30', 'catalog-sync')).toBe('2026-06-30T07:00:00.000Z');
    expect(slotTime('2026-06-30', 'rank-collect')).toBe('2026-06-30T08:00:00.000Z');
    expect(slotTime('2026-06-30', 'report-build')).toBe('2026-06-30T08:30:00.000Z');
    expect([backoffMs(1), backoffMs(2), backoffMs(3)]).toEqual([30_000, 60_000, 120_000]);
  });
  it('attemptError: 오류 시나리오만, 리포트는 실패하지 않고, 오늘 첫 수집은 모든 시도 실패', () => {
    expect(attemptError('normal', 'rank-collect', true, 1)).toBeNull();
    expect(attemptError('empty', 'catalog-sync', false, 1)).toBeNull();
    expect(attemptError('error', 'report-build', true, 1)).toBeNull();
    expect(attemptError('error', 'rank-collect', true, 3)).toBe('SOURCE_UNAVAILABLE');
    expect(attemptError('error', 'rank-collect', false, 1)).toBe('SOURCE_TIMEOUT');
    expect(attemptError('error', 'rank-collect', false, 2)).toBeNull();
    expect(attemptError('error', 'catalog-sync', true, 1)).toBe('SOURCE_TIMEOUT');
    expect(attemptError('error', 'catalog-sync', true, 2)).toBeNull();
  });
});

describe('CSV 열', () => {
  it('머리글 순서와 빈 값', () => {
    const sample: SnapshotRow = {
      rank: 1,
      itemId: 'ext-mkt-2-001',
      name: 'Harbor Legion',
      prevRank: 3,
      delta: 2,
      isNew: false,
      watched: false,
      match: { judgement: 'not-carried', score: 0, matchId: null, matchName: null },
    };
    expect(toCsv([sample], SNAPSHOT_CSV_COLUMNS).split('\r\n')).toEqual([
      'rank,item_id,name,prev_rank,delta,judgement,score,matched_title',
      '1,ext-mkt-2-001,Harbor Legion,3,2,not-carried,0,',
      '',
    ]);
  });
});
