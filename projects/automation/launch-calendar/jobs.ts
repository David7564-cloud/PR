import type { Scenario } from '@synthetic/scenarios';
import { JOB_DEFS, pad3, type JobChange, type JobDef, type JobHealth, type JobId, type JobRunRecord, type JobsData, type JobView, type LcState } from './domain';

/** 한 번 실행 안의 최대 시도 수, 멈춤 판정 배수(주기의 몇 배를 넘기면 멈춤), 처음 기록 수, 화면에 보일 최근 기록 수(이 데모에서 정한 값). */
export const MAX_ATTEMPTS = 3;
export const STALL_FACTOR = 2;
export const SEED_RUNS = 4;
export const RECENT_RUNS = 5;
/** 오류 시나리오에서 계속 실패하는 잡과 멈춘 잡. */
export const FAILING_JOB: JobId = 'news-feed';
export const STALLED_JOB: JobId = 'meeting-feed';

const HOUR = 3_600_000;
export const addHours = (iso: string, h: number): string => new Date(Date.parse(iso) + h * HOUR).toISOString();
export const addMinutes = (iso: string, m: number): string => new Date(Date.parse(iso) + m * 60_000).toISOString();
const runNo = (id: string) => Number(id.slice('run-'.length)) || 0;

/** 그 잡의 기록, 최신 먼저. */
export function runsOf(runs: readonly JobRunRecord[], jobId: JobId): JobRunRecord[] {
  return runs.filter((r) => r.jobId === jobId).sort((a, b) => b.at.localeCompare(a.at) || runNo(b.id) - runNo(a.id));
}

/** 최신부터 이어진 실패 수(최신 먼저 정렬된 기록). */
export function consecutiveFailures(newestFirst: readonly JobRunRecord[]): number {
  let n = 0;
  for (const r of newestFirst) {
    if (r.status !== 'failed') break;
    n += 1;
  }
  return n;
}

export function nextRunAt(def: JobDef, last: JobRunRecord | null, clock: string): string {
  return last ? addHours(last.at, def.everyHours) : clock;
}

/** 마지막 실행이 주기 × STALL_FACTOR 보다 오래됐다. 기록이 없으면 멈춤으로 보지 않는다. */
export function isStalled(def: JobDef, last: JobRunRecord | null, clock: string): boolean {
  return last !== null && Date.parse(clock) - Date.parse(last.at) > def.everyHours * STALL_FACTOR * HOUR;
}

/** 연속 2회 이상 실패 → failing(빨간 배지), 아니면 멈춤 → stalled('!' 배지). */
export function jobHealth(failures: number, stalled: boolean): JobHealth {
  if (failures >= 2) return 'failing';
  return stalled ? 'stalled' : 'ok';
}

export function jobView(def: JobDef, runs: readonly JobRunRecord[], clock: string): JobView {
  const mine = runsOf(runs, def.id);
  const last = mine[0] ?? null;
  const failures = consecutiveFailures(mine);
  return {
    id: def.id,
    everyHours: def.everyHours,
    last,
    nextAt: nextRunAt(def, last, clock),
    failures,
    health: jobHealth(failures, isStalled(def, last, clock)),
    recent: mine.slice(0, RECENT_RUNS),
  };
}

export function jobsData(s: Pick<LcState, 'runs' | 'clock'>): JobsData {
  return { clock: s.clock, jobs: JOB_DEFS.map((d) => jobView(d, s.runs, s.clock)) };
}

/** 오류 시나리오의 실패 주입: 실패 잡은 모든 시도, 다른 잡은 짝수 번째 실행의 첫 시도(재시도로 성공). */
export function jobShouldFail(scenario: Scenario, jobId: JobId, runIndex: number, attempt: number): boolean {
  return scenario === 'error' && (jobId === FAILING_JOB || (attempt === 1 && runIndex % 2 === 0));
}

/** 규칙상 처음 성공하는 시도 번호(1~MAX_ATTEMPTS). 모든 시도가 실패하면 null. */
export function firstSuccessAttempt(scenario: Scenario, jobId: JobId, runIndex: number): number | null {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (!jobShouldFail(scenario, jobId, runIndex, attempt)) return attempt;
  }
  return null;
}

/** 잡 한 번 실행. 가상 시계를 1분 나아가게 하고 최대 MAX_ATTEMPTS 번 시도한다. 성공하면 perform 이 상태를 고치고 바뀐 내용을 돌려준다. */
export function runJob(s: LcState, def: JobDef, perform: (s: LcState) => JobChange): JobRunRecord {
  s.clock = addMinutes(s.clock, 1);
  const runIndex = runsOf(s.runs, def.id).length + 1;
  const success = firstSuccessAttempt(s.scenario, def.id, runIndex);
  const failed = success === null;
  const attempts = success ?? MAX_ATTEMPTS;
  s.seq.run += 1;
  const record: JobRunRecord = {
    id: `run-${pad3(s.seq.run)}`,
    jobId: def.id,
    at: s.clock,
    status: failed ? 'failed' : 'success',
    attempts,
    error: failed ? 'SIMULATED_TIMEOUT' : null,
    change: failed ? null : perform(s),
  };
  s.runs.push(record);
  return record;
}

const changeKind = (def: JobDef): JobChange['kind'] => (def.source ? 'imported' : def.id === 'merge-check' ? 'matched' : 'todo');

/** 처음 기록의 엇갈림(시간): 잡 순서 i 에 주기 × (i+1)/(잡 수+1). 처음 화면의 다음 실행은 지금 + 이 값(결정적). */
export function seedOffsetHours(def: JobDef): number {
  const i = JOB_DEFS.findIndex((d) => d.id === def.id);
  return (def.everyHours * (i + 1)) / (JOB_DEFS.length + 1);
}

/**
 * 처음 기록: 잡마다 주기 간격으로 SEED_RUNS 번(바뀐 내용 0건).
 * 다음 실행이 한꺼번에 '지금' 이 되지 않게 잡마다 기록을 엇갈려 둔다(seedOffsetHours): 그래서 수동 실행 한 번(+1분)으로 다른 잡이 모두 지연되지 않는다.
 * 오류 시나리오: 실패 잡의 마지막 2번은 실패, 멈춘 잡은 마지막 실행이 주기의 3배 전이 되도록 앞당긴다.
 * 시도 수는 runJob 과 같은 실패 주입 규칙을 따른다(가장 오래된 기록이 1번째 실행). 실패 잡의 앞 2번은 실패가 시작되기 전 기록이라 한 번에 성공한 것으로 둔다.
 */
export function seedRuns(scenario: Scenario, clock: string): JobRunRecord[] {
  const drafts: Omit<JobRunRecord, 'id'>[] = [];
  for (const def of JOB_DEFS) {
    // 멈춘 잡은 엇갈림 없이 마지막 실행을 주기의 3배 전으로 둔다.
    const shift = scenario === 'error' && def.id === STALLED_JOB ? STALL_FACTOR * def.everyHours : -seedOffsetHours(def);
    for (let k = SEED_RUNS; k >= 1; k--) {
      const failed = scenario === 'error' && def.id === FAILING_JOB && k <= 2;
      const runIndex = SEED_RUNS - k + 1;
      drafts.push({
        jobId: def.id,
        at: addHours(clock, -(k * def.everyHours + shift)),
        status: failed ? 'failed' : 'success',
        attempts: failed ? MAX_ATTEMPTS : firstSuccessAttempt(scenario, def.id, runIndex) ?? 1,
        error: failed ? 'SIMULATED_TIMEOUT' : null,
        change: failed ? null : { kind: changeKind(def), count: 0 },
      });
    }
  }
  return drafts.sort((a, b) => a.at.localeCompare(b.at) || a.jobId.localeCompare(b.jobId)).map((d, i) => ({ id: `run-${pad3(i + 1)}`, ...d }));
}
