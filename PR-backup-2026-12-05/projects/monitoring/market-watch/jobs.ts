import { createJobRunner, type JobRun } from '@shared/engine/job-runner';
import type { HandlerContext } from '@shared/mock-api/types';
import { ATTEMPT_MS, attemptError, backoffMs, MAX_RETRIES, RUN_HISTORY_LIMIT, type JobId, type MwState } from './domain';
import { externalChannels } from './generator';
import { createSimClock } from './sim-clock';
import { loadRuns, runsKey, worldFor } from './state';
import { watchRows } from './views';

/** 시도 한 번이 성공했을 때 하는 일. 상태를 고치고 결과(구조화 복제 가능한 값)를 돌려준다. */
function perform(s: MwState, jobId: JobId, slot: string, at: string): unknown {
  const world = worldFor(s.seed, s.scenario);
  if (jobId === 'rank-collect') {
    if (!s.collected.includes(slot)) s.collected = [...s.collected, slot].sort();
    return { date: slot, channels: externalChannels(world).length };
  }
  if (jobId === 'report-build') {
    if (!s.collected.includes(slot)) throw new Error('NOT_COLLECTED');
    s.reports[slot] = at;
    s.reportWatch = { ...(s.reportWatch ?? {}), [slot]: watchRows(world, s, slot) };
    return { date: slot, delivery: 'simulated' };
  }
  return { date: slot, catalog: world.titles.length };
}

/**
 * 실행 기록(최신순)을 limit 개로 줄인다. 다만 회차(label)마다 결과를 정하는 실행 — 최신 성공, 성공이 없으면 최신 실행 — 은
 * 한도와 관계없이 남겨, 같은 날 여러 번 실행해도 지난 회차가 "기록 없음 = 누락"으로 바뀌지 않게 한다. 순서는 그대로.
 */
export function pruneRuns(runs: readonly JobRun[], limit: number): JobRun[] {
  if (runs.length <= limit) return [...runs];
  const keep = new Set<JobRun>(runs.slice(0, limit));
  const decided = new Map<string, JobRun>();
  for (const r of runs) if (r.status === 'success' && !decided.has(r.label)) decided.set(r.label, r);
  for (const r of runs) if (!decided.has(r.label)) decided.set(r.label, r);
  for (const r of decided.values()) keep.add(r);
  return runs.filter((r) => keep.has(r));
}

/**
 * 오늘 회차의 작업 하나를 JobRunner 로 실행한다. mutateState 안(저장소 잠금 중)에서만 부른다.
 * 가상 시계를 써서 실제로 기다리지 않고, 시도 시간(ATTEMPT_MS)과 백오프 간격만 시각에 남긴다.
 * 이력 키 runs:<jobId> 는 이 함수만 쓰고 호출은 잠금으로 직렬화된다(JobRunner 의 "키 하나에 실행기 하나" 조건).
 */
export async function executeJob(ctx: HandlerContext, s: MwState, jobId: JobId, historyLimit = RUN_HISTORY_LIMIT): Promise<JobRun> {
  const slot = s.today;
  const firstRunOfToday = (await loadRuns(ctx, jobId)).every((r) => r.label !== slot);
  // 전제 조건 실패(리포트할 회차가 수집되지 않음)는 다시 시도해도 바뀌지 않으므로 재시도·백오프 없이 한 번만 시도하고 실패로 남긴다.
  const precondition = jobId === 'report-build' && !s.collected.includes(slot) ? 'NOT_COLLECTED' : null;
  const clock = createSimClock(s.clock);
  const runner = createJobRunner({ store: ctx.store, historyKey: runsKey(jobId), historyLimit: Number.MAX_SAFE_INTEGER, now: clock.now, sleep: clock.sleep, retryDelayMs: backoffMs });
  const run = await runner.execute({
    id: jobId,
    label: slot,
    maxRetries: precondition ? 0 : MAX_RETRIES,
    run: async ({ attempt }) => {
      clock.advance(ATTEMPT_MS);
      const code = precondition ?? attemptError(s.scenario, jobId, firstRunOfToday, attempt);
      if (code) throw new Error(code);
      return perform(s, jobId, slot, clock.iso());
    },
  });
  // JobRunner 는 자르지 않게 두고(위 historyLimit), 회차 결과를 지키며 여기서 줄인다. 저장소 잠금 안이라 경쟁 없음.
  await ctx.store.set(runsKey(jobId), pruneRuns(await loadRuns(ctx, jobId), historyLimit));
  s.clock = clock.iso();
  if (s.since[jobId] === null) s.since[jobId] = slot;
  return run;
}
