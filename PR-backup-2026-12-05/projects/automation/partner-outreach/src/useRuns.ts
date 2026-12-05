import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi, type UseApiResult } from '@shared/demo-kit/useApi';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { createJobRunner, type JobRun } from '@shared/engine/job-runner';
import { API, RUN_HISTORY_KEY } from '../domain';

export const COLLECT_JOB = 'collect';
export const QUEUE_JOB = 'send-queue';
export type RunJobId = typeof COLLECT_JOB | typeof QUEUE_JOB;
const SPECS: Record<RunJobId, string> = { [COLLECT_JOB]: `POST ${API}/collect`, [QUEUE_JOB]: `POST ${API}/queue/run` };
/** 재시도하는 오류는 일시 오류(시뮬레이션 타임아웃)뿐. 다시 해도 같은 전제 조건 실패는 한 번만 시도하고 실패로 기록한다. */
export const RETRYABLE_CODES: readonly string[] = ['SIMULATED_TIMEOUT'];
/** 이력 보관 수(임의값). 실행 번호는 이력 수가 아니라 라벨의 번호로 세므로 잘려도 어긋나지 않는다. */
export const RUN_HISTORY_LIMIT = 100;

/** 실행 라벨 `<작업>-<실행 번호>`(소문자 kebab-case). */
export const runLabel = (jobId: RunJobId, runIndex: number): string => `${jobId}-${runIndex}`;

/**
 * 다음 실행 번호 = 그 작업의 라벨 번호 최댓값 + 1. 이력은 최신순으로 잘리므로 최댓값(가장 최근 실행)은 늘 남는다.
 * 이력 수로 세면 보관 한도에서 번호가 멈춰, 오류 시나리오의 "3번째 실행마다 실패" 규칙이 매번 실패로 굳을 수 있다.
 */
export function nextRunIndex(history: readonly JobRun[], jobId: RunJobId): number {
  let max = 0;
  for (const r of history) {
    if (r.jobId !== jobId) continue;
    const m = /-(\d+)$/.exec(r.label);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

export interface RunsHandle {
  /** 작업 실행. 다른 실행이 진행 중이면 바로 null(두 번 실행 방지). 중단(세계 변경·화면 떠남)되면 null. */
  run: (jobId: RunJobId) => Promise<JobRun | null>;
  running: boolean;
  /** 마지막(또는 진행 중) 실행. 세계가 바뀌면 비운다. */
  live: JobRun | null;
  history: UseApiResult<JobRun[]>;
}

/**
 * 수집·발송 큐 작업 실행기(JobRunner 하나, 이력 키 하나). 앱(화면 바깥)에 하나만 둔다.
 * - 한 번에 하나만 실행(동기 가드). 가드는 성공·실패·중단과 관계없이 항상 풀린다.
 * - 키트 `useLifetime(api)` 토큰을 JobRunner `signal` 로 넘긴다: 세계가 바뀐 뒤 늦게 끝난 실행은 이력을 남기지 않고,
 *   다시 읽기 없이 null 을 돌려준다(화면은 토스트·포커스 이동을 하지 않는다).
 * - 일시 오류만 최대 2번 더 시도한다(`RETRYABLE_CODES`).
 * - 목록·이력 다시 읽기는 부르는 쪽(앱의 변경 요청 실행기)이 한 번 한다(여기서 또 하면 두 번 읽음).
 */
export function useRuns(retryDelayMs = 400): RunsHandle {
  const { api, store, version } = useDemoWorld();
  const lifetime = useLifetime(api);
  const [live, setLive] = useState<JobRun | null>(null);
  const guard = useRef<object | null>(null);
  const [running, setRunning] = useState(false);
  /** 진행 중 실행의 수명 토큰. 중단된 실행의 진행 알림은 화면에 올리지 않는다. */
  const liveToken = useRef<{ readonly aborted: boolean } | null>(null);
  const runner = useMemo(
    () =>
      createJobRunner({
        store,
        historyKey: RUN_HISTORY_KEY,
        historyLimit: RUN_HISTORY_LIMIT,
        retryDelayMs,
        onUpdate: (r) => {
          if (liveToken.current && !liveToken.current.aborted) setLive(r);
        },
      }),
    [store, retryDelayMs],
  );
  useEffect(
    () => () => {
      // 세계(API)가 바뀌면 이전 세계의 진행 표시·가드를 버린다(늦게 끝난 실행의 finally 는 새 가드를 건드리지 않는다).
      guard.current = null;
      setRunning(false);
      setLive(null);
    },
    [api],
  );
  const history = useApi(() => runner.history(), [runner, version]);

  const run = useCallback(
    async (jobId: RunJobId): Promise<JobRun | null> => {
      if (guard.current) return null;
      const op = {};
      guard.current = op;
      setRunning(true);
      const token = lifetime();
      liveToken.current = token;
      try {
        const runIndex = nextRunIndex(await runner.history(), jobId);
        if (token.aborted) return null;
        const result = await runner.execute({
          id: jobId,
          label: runLabel(jobId, runIndex),
          maxRetries: 2,
          signal: token,
          retryable: (e) => e instanceof Error && RETRYABLE_CODES.includes(e.message),
          run: async ({ attempt }) => {
            try {
              return await callApi(api, SPECS[jobId], { runIndex, attempt });
            } catch (e) {
              // 이력에는 화면에서 번역할 오류 코드만 남긴다.
              throw new Error(errorCode(e));
            }
          },
        });
        if (token.aborted) return null;
        setLive(result);
        return result;
      } finally {
        if (guard.current === op) {
          guard.current = null;
          setRunning(false);
        }
      }
    },
    [runner, api, lifetime],
  );
  return { run, running, live, history };
}
