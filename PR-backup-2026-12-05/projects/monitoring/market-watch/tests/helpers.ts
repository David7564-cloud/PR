import type { JobAttempt, JobRun } from '@shared/engine/job-runner';
import { slotTime, type JobId } from '../domain';

/** 데모의 가상 시각 시작(오늘 08:00). */
export const NOW = '2026-06-30T08:00:00.000Z';
export const noSleep = async (): Promise<void> => {};
/** 지연 0·무작위 오류 0. 시나리오 규칙(M8)만 결정적으로 적용된다. */
export const FAST_API = { latencyMs: [0, 0] as [number, number], sleep: noSleep, errorRate: 0 };

/** slot 회차의 실행 기록. outcomes = 시도별 성공 여부(마지막이 결과). 시도마다 20초, 백오프 없이 이어 붙인다. */
export function makeRun(jobId: JobId, slot: string, outcomes: boolean[]): JobRun {
  const start = Date.parse(slotTime(slot, jobId));
  const attempts: JobAttempt[] = outcomes.map((ok, i) => ({
    n: i + 1,
    startedAt: new Date(start + i * 20_000).toISOString(),
    finishedAt: new Date(start + (i + 1) * 20_000).toISOString(),
    ok,
    ...(ok ? {} : { error: 'SOURCE_TIMEOUT' }),
  }));
  return {
    id: `${jobId}-${slot}-test`,
    jobId,
    label: slot,
    status: outcomes[outcomes.length - 1] ? 'success' : 'failed',
    attempts,
    createdAt: attempts[0].startedAt,
    finishedAt: attempts[attempts.length - 1].finishedAt,
  };
}
