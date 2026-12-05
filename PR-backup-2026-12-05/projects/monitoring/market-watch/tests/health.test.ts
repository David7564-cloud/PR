import { describe, expect, it } from 'vitest';
import type { JobRun } from '@shared/engine/job-runner';
import { addDays } from '@synthetic/world';
import type { JobId } from '../domain';
import { historyRows, jobHealth, slotStatuses } from '../health';
import { makeRun, NOW } from './helpers';

const TODAY = '2026-06-30';
const SINCE = '2026-06-17';

/** SINCE 부터 to 까지 날마다 한 번에 성공한 실행(skip 날짜 제외), 최신순. */
function daily(jobId: JobId, to: string, skip: string[] = []): JobRun[] {
  const runs: JobRun[] = [];
  for (let d = SINCE; d <= to; d = addDays(d, 1)) if (!skip.includes(d)) runs.push(makeRun(jobId, d, [true]));
  return runs.reverse();
}

describe('slotStatuses', () => {
  it('since 가 없으면 회차가 없다', () => {
    expect(slotStatuses('rank-collect', [], null, TODAY, NOW)).toEqual([]);
  });
  it('감시 구간은 오늘 포함 14일이고, 아직 예정 시각이 안 된 회차는 뺀다', () => {
    const cat = slotStatuses('catalog-sync', daily('catalog-sync', TODAY), '2026-06-01', TODAY, NOW);
    expect(cat).toHaveLength(14);
    expect(cat[0].slot).toBe('2026-06-17');
    expect(cat[13]).toEqual({ slot: '2026-06-30', status: 'success' });
    const report = slotStatuses('report-build', daily('report-build', '2026-06-29'), SINCE, TODAY, NOW);
    expect(report.at(-1)?.slot).toBe('2026-06-29');
  });
  it('실패 실행은 failed, 기록 없이 유예가 지나면 missed, 유예 안이면 pending', () => {
    const runs = [...daily('rank-collect', '2026-06-29', ['2026-06-25', '2026-06-27']), makeRun('rank-collect', '2026-06-25', [false, false, false])];
    const by = Object.fromEntries(slotStatuses('rank-collect', runs, SINCE, TODAY, NOW).map((s) => [s.slot, s.status]));
    expect(by['2026-06-25']).toBe('failed');
    expect(by['2026-06-27']).toBe('missed');
    expect(by['2026-06-28']).toBe('success');
    expect(by['2026-06-30']).toBe('pending');
  });
});

describe('jobHealth', () => {
  it('기록이 없으면 no-data', () => {
    expect(jobHealth('catalog-sync', [], null, TODAY, NOW)).toEqual({
      jobId: 'catalog-sync',
      schedule: '07:00',
      status: 'no-data',
      lastSuccessAt: null,
      consecutiveFailures: 0,
      stale: false,
      slots: [],
    });
  });
  it('매일 성공하면 ok, 마지막 성공은 가장 늦은 성공의 종료 시각', () => {
    expect(jobHealth('rank-collect', daily('rank-collect', '2026-06-29'), SINCE, TODAY, NOW)).toMatchObject({
      status: 'ok',
      lastSuccessAt: '2026-06-29T08:00:20.000Z',
      consecutiveFailures: 0,
      stale: false,
    });
  });
  it('오늘 회차가 실패하면 연속 실패 1, 마지막 성공이 36시간 안이라 지연은 아니다', () => {
    const runs = [makeRun('rank-collect', TODAY, [false, false, false]), ...daily('rank-collect', '2026-06-29')];
    expect(jobHealth('rank-collect', runs, SINCE, TODAY, NOW)).toMatchObject({ status: 'failing', consecutiveFailures: 1, stale: false });
  });
  it('회차 누락이 이어져 마지막 성공이 36시간을 넘으면 stale', () => {
    const h = jobHealth('catalog-sync', daily('catalog-sync', '2026-06-26'), SINCE, TODAY, NOW);
    expect(h).toMatchObject({ status: 'stale', consecutiveFailures: 3, stale: true, lastSuccessAt: '2026-06-26T07:00:20.000Z' });
    expect(h.slots.slice(-4).map((s) => s.status)).toEqual(['missed', 'missed', 'missed', 'pending']);
  });
  it('한 번도 성공하지 못했고 실패가 있으면 stale', () => {
    const h = jobHealth('rank-collect', [makeRun('rank-collect', '2026-06-28', [false])], '2026-06-28', TODAY, NOW);
    expect(h).toMatchObject({ status: 'stale', lastSuccessAt: null, consecutiveFailures: 2, stale: true });
  });
  it('예정 시각 전에 실행한 회차도 기록이 있으면 회차에 보인다(실패만 있으면 ok 가 아니다)', () => {
    // 가상 시각 08:00 < 리포트 예정 08:30. 실행 기록이 없는 미래 회차만 뺀다.
    const failed = jobHealth('report-build', [makeRun('report-build', TODAY, [false, false, false])], TODAY, TODAY, NOW);
    expect(failed.slots).toEqual([{ slot: TODAY, status: 'failed' }]);
    expect(failed.status).not.toBe('ok');
    expect(failed.consecutiveFailures).toBe(1);
    const early = jobHealth('report-build', [makeRun('report-build', TODAY, [true]), ...daily('report-build', '2026-06-29')], SINCE, TODAY, NOW);
    expect(early.slots.at(-1)).toEqual({ slot: TODAY, status: 'success' });
    expect(early.status).toBe('ok');
  });
});

describe('historyRows', () => {
  it('실행 기록과 회차 누락을 최신순으로 합친다', () => {
    const runs = [makeRun('rank-collect', '2026-06-28', [false, true]), makeRun('rank-collect', '2026-06-26', [true])];
    const rows = historyRows('rank-collect', runs, slotStatuses('rank-collect', runs, '2026-06-26', TODAY, NOW));
    expect(rows.map((r) => [r.slot, r.status, r.error])).toEqual([
      ['2026-06-29', 'missed', 'MISSED_RUN'],
      ['2026-06-28', 'success', 'SOURCE_TIMEOUT'],
      ['2026-06-27', 'missed', 'MISSED_RUN'],
      ['2026-06-26', 'success', null],
    ]);
    expect(rows[0]).toMatchObject({ key: 'missed-rank-collect-2026-06-29', attempts: [], at: '2026-06-29T08:00:00.000Z' });
  });
});
