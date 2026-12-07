import { describe, expect, it } from 'vitest';
import { launchWorld } from '@synthetic/launch-world';
import { JOB_DEFS, type JobChange, type JobRunRecord, type LcState } from '../domain';
import { initialState } from '../generator';
import {
  addHours, addMinutes, consecutiveFailures, FAILING_JOB, isStalled, jobHealth, jobsData, jobShouldFail, MAX_ATTEMPTS, nextRunAt, RECENT_RUNS, runJob, runsOf, seedRuns, STALLED_JOB,
} from '../jobs';

const CLOCK = '2026-06-30T09:00:00.000Z';
const run = (over: Partial<JobRunRecord>): JobRunRecord => ({
  id: 'run-001', jobId: 'store-feed', at: CLOCK, status: 'success', attempts: 1, error: null, change: null, ...over,
});
const store = JOB_DEFS[0];

describe('기록 계산', () => {
  it('runsOf: 그 잡만 최신 먼저', () => {
    const runs = [run({ id: 'run-001', at: '2026-06-29T00:00:00.000Z' }), run({ id: 'run-002', jobId: 'news-feed' }), run({ id: 'run-003', at: '2026-06-30T00:00:00.000Z' })];
    expect(runsOf(runs, 'store-feed').map((r) => r.id)).toEqual(['run-003', 'run-001']);
  });
  it('runsOf: 같은 시각이면 실행 번호가 큰 것이 먼저', () => {
    const runs = [run({ id: 'run-002' }), run({ id: 'run-010' }), run({ id: 'run-009' })];
    expect(runsOf(runs, 'store-feed').map((r) => r.id)).toEqual(['run-010', 'run-009', 'run-002']);
  });
  it('consecutiveFailures: 최신부터 이어진 실패만', () => {
    expect(consecutiveFailures([run({ status: 'failed' }), run({ status: 'failed' }), run({}), run({ status: 'failed' })])).toBe(2);
    expect(consecutiveFailures([])).toBe(0);
  });
  it('nextRunAt: 마지막 실행 + 주기, 기록이 없으면 지금', () => {
    expect(nextRunAt(store, run({}), CLOCK)).toBe('2026-06-30T15:00:00.000Z');
    expect(nextRunAt(store, null, CLOCK)).toBe(CLOCK);
  });
  it('isStalled: 주기의 2배를 넘겨야 멈춤', () => {
    expect(isStalled(store, run({ at: addHours(CLOCK, -12) }), CLOCK)).toBe(false);
    expect(isStalled(store, run({ at: addHours(CLOCK, -12.5) }), CLOCK)).toBe(true);
    expect(isStalled(store, null, CLOCK)).toBe(false);
  });
  it('jobHealth: 연속 2회 실패가 멈춤보다 앞선다', () => {
    expect(jobHealth(2, true)).toBe('failing');
    expect(jobHealth(1, true)).toBe('stalled');
    expect(jobHealth(1, false)).toBe('ok');
  });
});

describe('실패 주입', () => {
  it('오류 시나리오에서만: 실패 잡은 항상, 나머지는 짝수 번째 실행의 첫 시도', () => {
    expect(jobShouldFail('normal', FAILING_JOB, 1, 1)).toBe(false);
    expect(jobShouldFail('error', FAILING_JOB, 1, 3)).toBe(true);
    expect(jobShouldFail('error', 'store-feed', 2, 1)).toBe(true);
    expect(jobShouldFail('error', 'store-feed', 2, 2)).toBe(false);
    expect(jobShouldFail('error', 'store-feed', 3, 1)).toBe(false);
  });
});

describe('seedRuns·jobsData', () => {
  it('보통: 잡마다 4번 성공, 모두 정상', () => {
    const runs = seedRuns('normal', CLOCK);
    expect(runs).toHaveLength(JOB_DEFS.length * 4);
    expect(runs.map((r) => r.id)).toEqual(runs.map((_, i) => `run-${String(i + 1).padStart(3, '0')}`));
    expect(runs.every((r) => r.at < CLOCK)).toBe(true);
    expect(jobsData({ runs, clock: CLOCK }).jobs.map((j) => j.health)).toEqual(JOB_DEFS.map(() => 'ok'));
  });
  it('오류: 실패 잡은 연속 2회 실패, 멈춘 잡은 주기의 3배 전이 마지막', () => {
    const data = jobsData({ runs: seedRuns('error', CLOCK), clock: CLOCK });
    const by = Object.fromEntries(data.jobs.map((j) => [j.id, j]));
    expect(by[FAILING_JOB]).toMatchObject({ health: 'failing', failures: 2 });
    expect(by[FAILING_JOB].last).toMatchObject({ status: 'failed', attempts: MAX_ATTEMPTS, error: 'SIMULATED_TIMEOUT' });
    expect(by[STALLED_JOB].health).toBe('stalled');
    expect(data.jobs.filter((j) => j.health === 'ok')).toHaveLength(3);
    expect(by['store-feed'].recent).toHaveLength(4);
  });
});

describe('runJob', () => {
  const fresh = (scenario: 'normal' | 'error'): LcState => initialState(launchWorld(42, scenario));
  it('시계를 1분 나아가게 하고 성공하면 perform 결과를 바뀐 내용으로 남긴다', () => {
    const s = fresh('normal');
    const before = s.runs.length;
    const rec = runJob(s, store, () => ({ kind: 'imported', count: 3 }));
    expect(s.clock).toBe('2026-06-30T09:01:00.000Z');
    expect(rec).toMatchObject({ jobId: 'store-feed', at: s.clock, status: 'success', attempts: 1, change: { kind: 'imported', count: 3 } });
    expect(s.runs).toHaveLength(before + 1);
    expect(rec.id).toBe(`run-${String(before + 1).padStart(3, '0')}`);
  });
  it('오류 시나리오: 실패 잡은 3번 시도 뒤 실패(perform 안 부름), 짝수 번째 실행은 재시도로 성공', () => {
    const s = fresh('error');
    let called = 0;
    const news = JOB_DEFS.find((d) => d.id === FAILING_JOB)!;
    const perform = (): JobChange => {
      called += 1;
      return { kind: 'imported', count: 0 };
    };
    expect(runJob(s, news, perform)).toMatchObject({ status: 'failed', attempts: 3, change: null });
    expect(called).toBe(0);
    expect(runJob(s, store, () => ({ kind: 'imported', count: 1 })).attempts).toBe(1);
    expect(runJob(s, store, () => ({ kind: 'imported', count: 1 })).attempts).toBe(2);
  });
  it('멈춘 잡을 수동 실행하면 멈춤이 풀린다', () => {
    const s = fresh('error');
    const meeting = JOB_DEFS.find((d) => d.id === STALLED_JOB)!;
    runJob(s, meeting, () => ({ kind: 'imported', count: 0 }));
    expect(jobsData(s).jobs.find((j) => j.id === STALLED_JOB)?.health).toBe('ok');
  });
});

describe('처음 기록 세부', () => {
  const byJob = (runs: readonly JobRunRecord[]) => Object.fromEntries(JOB_DEFS.map((d) => [d.id, runsOf(runs, d.id)]));
  it('id 순서가 시각 순서와 같고, 같은 시각이면 잡 id 순', () => {
    const runs = seedRuns('normal', CLOCK);
    for (let i = 1; i < runs.length; i++) {
      const [a, b] = [runs[i - 1], runs[i]];
      expect(a.at < b.at || (a.at === b.at && a.jobId < b.jobId)).toBe(true);
    }
    // 처음 기록의 시각을 잡마다 엇갈리게 두어(2026-12-07 결정) 같은 시각에 겹치는 잡이 없다. 옛 기대값 ['meeting-feed', 'merge-check', 'store-feed', 'todo-digest'] 는 모든 잡이 주기 간격 그대로 맞춰져 있던 때의 것이다.
    expect(runs.filter((r) => r.at === addHours(CLOCK, -24)).map((r) => r.jobId)).toEqual([]);
  });
  it('바뀐 내용 종류: 원천 잡은 imported, merge-check 는 matched, todo-digest 는 todo', () => {
    const by = byJob(seedRuns('normal', CLOCK));
    expect(Object.fromEntries(JOB_DEFS.map((d) => [d.id, by[d.id].map((r) => r.change)]))).toEqual({
      'store-feed': Array(4).fill({ kind: 'imported', count: 0 }),
      'news-feed': Array(4).fill({ kind: 'imported', count: 0 }),
      'meeting-feed': Array(4).fill({ kind: 'imported', count: 0 }),
      'merge-check': Array(4).fill({ kind: 'matched', count: 0 }),
      'todo-digest': Array(4).fill({ kind: 'todo', count: 0 }),
    });
  });
  it('오류: 실패 행은 change null·오류 SIMULATED_TIMEOUT, 멈춘 잡 마지막 실행은 정확히 주기의 3배 전', () => {
    const by = byJob(seedRuns('error', CLOCK));
    expect(by[FAILING_JOB].map((r) => [r.status, r.change, r.error])).toEqual([
      ['failed', null, 'SIMULATED_TIMEOUT'],
      ['failed', null, 'SIMULATED_TIMEOUT'],
      ['success', { kind: 'imported', count: 0 }, null],
      ['success', { kind: 'imported', count: 0 }, null],
    ]);
    expect(by[STALLED_JOB][0].at).toBe(addHours(CLOCK, -72));
  });
  it('시도 수는 실패 주입 규칙과 같다: 오류 시나리오의 짝수 번째 실행은 재시도로 2번', () => {
    expect(seedRuns('normal', CLOCK).every((r) => r.attempts === 1)).toBe(true);
    const by = byJob(seedRuns('error', CLOCK));
    // 최신 먼저: 4·3·2·1 번째 실행
    expect(by['store-feed'].map((r) => r.attempts)).toEqual([2, 1, 2, 1]);
    expect(by[STALLED_JOB].map((r) => r.attempts)).toEqual([2, 1, 2, 1]);
    expect(by['todo-digest'].map((r) => r.attempts)).toEqual([2, 1, 2, 1]);
    expect(by[FAILING_JOB].map((r) => r.attempts)).toEqual([MAX_ATTEMPTS, MAX_ATTEMPTS, 1, 1]);
  });
});

describe('처음 기록의 다음 실행 엇갈림', () => {
  const offsets = (runs: JobRunRecord[]) => jobsData({ runs, clock: CLOCK }).jobs.map((j) => (Date.parse(j.nextAt) - Date.parse(CLOCK)) / 3_600_000);
  it('잡마다 다음 실행이 지금 뒤, 주기 안에 퍼져 있다(잡 순서 i 에 주기 × (i+1)/(잡 수+1))', () => {
    expect(offsets(seedRuns('normal', CLOCK))).toEqual([1, 1, 12, 8, 20]);
  });
  it('수동 실행 한 번(+1분) 뒤에도 다른 잡은 지연되지 않는다', () => {
    const s = initialState(launchWorld(42, 'normal'));
    runJob(s, JOB_DEFS[4], () => ({ kind: 'todo', count: 0 }));
    expect(jobsData(s).jobs.filter((j) => Date.parse(j.nextAt) < Date.parse(s.clock)).map((j) => j.id)).toEqual([]);
  });
  it('오류 시나리오의 멈춘 잡은 엇갈림 없이 주기의 3배 전이 마지막이다', () => {
    const o = offsets(seedRuns('error', CLOCK));
    expect(o[JOB_DEFS.findIndex((d) => d.id === STALLED_JOB)]).toBe(-48);
    expect(o.filter((h) => h > 0)).toHaveLength(4);
  });
});

describe('잡 화면 값', () => {
  const fresh = (): LcState => initialState(launchWorld(42, 'normal'));
  it('jobsData: 가상 시계와 다음 실행(마지막 실행 + 주기)', () => {
    const data = jobsData({ runs: seedRuns('error', CLOCK), clock: CLOCK });
    expect(data.clock).toBe(CLOCK);
    expect(data.jobs.find((j) => j.id === STALLED_JOB)?.nextAt).toBe(addHours(CLOCK, -48));
    const s = fresh();
    runJob(s, store, () => ({ kind: 'imported', count: 0 }));
    const view = jobsData(s);
    expect(view.clock).toBe(addMinutes(CLOCK, 1));
    expect(view.jobs.find((j) => j.id === 'store-feed')?.nextAt).toBe(addHours(addMinutes(CLOCK, 1), 6));
  });
  it('최근 기록은 5개, 최신 먼저', () => {
    const s = fresh();
    for (let i = 0; i < 7; i++) runJob(s, store, () => ({ kind: 'imported', count: i }));
    const recent = jobsData(s).jobs.find((j) => j.id === 'store-feed')!.recent;
    expect(RECENT_RUNS).toBe(5);
    expect(recent.map((r) => r.id)).toEqual(['run-027', 'run-026', 'run-025', 'run-024', 'run-023']);
    expect(recent.map((r) => r.change?.count)).toEqual([6, 5, 4, 3, 2]);
  });
  it('runJob 실패 기록: 오류 SIMULATED_TIMEOUT, 바뀐 내용 없음', () => {
    const s = initialState(launchWorld(42, 'error'));
    const news = JOB_DEFS.find((d) => d.id === FAILING_JOB)!;
    expect(runJob(s, news, () => ({ kind: 'imported', count: 1 }))).toMatchObject({ status: 'failed', error: 'SIMULATED_TIMEOUT', change: null });
    expect(runJob(s, store, () => ({ kind: 'imported', count: 1 }))).toMatchObject({ status: 'success', error: null });
  });
});
