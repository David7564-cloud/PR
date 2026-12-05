import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { createJobRunner, type JobRun } from '@shared/engine/job-runner';
import { API, jobIdOf, MAX_STEP_RETRIES, RUN_HISTORY_KEY, type LiveStep, type RunRecord, type RunStatus, type StepRecord, type Turn } from '../domain';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** 마무리 요청이 시뮬레이션 타임아웃으로 실패하면 더 시도하는 횟수(타임아웃은 핸들러 실행 전에 나므로 다시 보내도 안전). */
const FINISH_RETRIES = 2;
/** 화면을 떠났거나 시드·시나리오가 바뀌어 멈춘 실행의 job 오류 코드(이력에만 남고 서버로 보내지 않음). */
const ABORTED = 'ABORTED';

/** 끝내 실패한 job 의 마지막 오류 코드. */
const lastError = (job: JobRun): string => [...job.attempts].reverse().find((a) => !a.ok)?.error ?? 'INTERNAL';

/**
 * 승인된 턴을 실행한다(결정 A5): 실행 시작 → 단계마다 JobRunner job 하나(최대 2회 시도, 실행 이력은 데모 저장소)
 * → 한 단계가 끝내 실패하면 멈춤 → 그래도 반드시 마무리(/finish)를 보내 실행을 성공·실패로 닫는다.
 * 실패한 단계는 시도 수·마지막 오류 코드와 함께 마무리에 알린다(라우터 타임아웃은 핸들러 전에 나서 서버에 기록되지 않음).
 *
 * 실행은 컴포넌트 수명과 API 인스턴스에 묶인다: 화면을 떠나거나(언마운트) 시드·시나리오가 바뀌면(api 변경) 중단 표시를 하고,
 * 루프는 단계 사이·마무리 전에 이를 확인해 이전 API 로 더 요청하지 않는다(마무리도 보내지 않음, 결과는 null).
 * 동기 가드(inFlight)로 두 번 실행을 막고, 이미 실행 중이면 null 을 돌려준다.
 */
export function useRun({ stepDelayMs, retryDelayMs }: { stepDelayMs: number; retryDelayMs: number }) {
  const { api, store, refresh } = useDemoWorld();
  const [live, setLive] = useState<LiveStep | null>(null);
  const [busyTurn, setBusyTurn] = useState<string | null>(null);
  const inFlight = useRef(false);
  const lifetime = useRef({ aborted: false });
  useEffect(() => {
    const token = { aborted: false };
    lifetime.current = token;
    return () => {
      token.aborted = true;
      inFlight.current = false;
      setLive(null);
      setBusyTurn(null);
    };
  }, [api]);
  const runner = useMemo(
    () =>
      createJobRunner({
        store,
        historyKey: RUN_HISTORY_KEY,
        historyLimit: 100,
        retryDelayMs,
        onUpdate: (r) => setLive({ jobId: r.jobId, status: r.status, attempts: r.attempts.length }),
      }),
    [store, retryDelayMs],
  );

  const run = useCallback(
    async (sessionId: string, turn: Turn): Promise<RunStatus | null> => {
      if (inFlight.current) return null;
      inFlight.current = true;
      const token = lifetime.current;
      const base = `${API}/sessions/${sessionId}/turns/${turn.id}`;
      setBusyTurn(turn.id);
      try {
        const started = await callApi<RunRecord>(api, `POST ${base}/run`);
        if (token.aborted) return null;
        refresh();
        let failedStep: { stepId: string; attempts: number; error: string } | undefined;
        for (const step of turn.plan.filter((p) => !p.skipped)) {
          const job = await runner.execute({
            id: jobIdOf(turn.id, step.id),
            label: step.tool,
            maxRetries: MAX_STEP_RETRIES,
            run: async ({ attempt }) => {
              if (token.aborted) throw new Error(ABORTED);
              try {
                return await callApi<StepRecord>(api, `POST ${base}/steps/${step.id}`, { runSeq: started.runSeq, attempt });
              } catch (e) {
                // 이력에는 화면에서 번역할 오류 코드만 남긴다(핸들러 메시지는 저장·표시하지 않음).
                throw new Error(errorCode(e));
              }
            },
          });
          if (token.aborted) return null;
          refresh();
          if (job.status === 'failed') {
            failedStep = { stepId: step.id, attempts: job.attempts.length, error: lastError(job) };
            break;
          }
          if (stepDelayMs > 0) await wait(stepDelayMs);
          if (token.aborted) return null;
        }
        for (let attempt = 0; ; attempt++) {
          if (token.aborted) return null;
          try {
            const finished = await callApi<RunRecord>(api, `POST ${base}/finish`, { runSeq: started.runSeq, failedStep });
            return finished.status;
          } catch (e) {
            if (attempt >= FINISH_RETRIES || errorCode(e) !== 'SIMULATED_TIMEOUT') throw e;
          }
        }
      } catch (e) {
        // 멈춘 실행의 늦은 실패는 알리지 않는다(이미 다른 화면·다른 세계).
        if (token.aborted) return null;
        throw e;
      } finally {
        if (!token.aborted) {
          inFlight.current = false;
          setLive(null);
          setBusyTurn(null);
          refresh();
        }
      }
    },
    [api, runner, refresh, stepDelayMs],
  );

  return { run, live, busyTurn };
}
