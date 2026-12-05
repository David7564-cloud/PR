import { useCallback, useMemo, useRef, useState } from 'react';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { createJobRunner, type JobRun } from '@shared/engine/job-runner';
import { API, SYNC_HISTORY_KEY, type SyncResult } from '../domain';

export const SYNC_JOB_ID = 'feed-sync';
/** 실패하면 더 시도하는 횟수. 오류 시나리오에서 1차 시도가 항상 실패하므로 2 이상이어야 보통 실행이 회복된다. */
export const SYNC_MAX_RETRIES = 2;
/** 이력 보관 개수. 실행 번호(runIndex = 이력 수 + 1)가 멈추지 않도록 넉넉히 둔다. */
const HISTORY_LIMIT = 500;

/**
 * 피드 동기화 작업(JobRunner): 실패하면 최대 SYNC_MAX_RETRIES 번 더 시도하고 실행 이력을 데모 저장소에 남긴다.
 * 한 번에 하나만 실행한다: 동기 가드(inFlight)로 빠른 두 번 클릭이 같은 runIndex 로 두 번 실행되는 것을 막고,
 * 시작하자마자 running 을 참으로 만든다. 이미 실행 중이면 run() 은 null 을 돌려준다.
 * 시드·시나리오가 바뀌었거나 화면을 떠났으면(useLifetime) 더 시도하지 않고, 새 저장소에 이력을 남기거나 다시 읽지 않고
 * null 을 돌려준다(이전 세계의 늦은 실행).
 */
export function useSync(retryDelayMs = 400) {
  const { api, store, refresh, version } = useDemoWorld();
  const [live, setLive] = useState<JobRun | null>(null);
  const [starting, setStarting] = useState(false);
  const inFlight = useRef(false);
  const lifetime = useLifetime(api);
  const runner = useMemo(
    () => createJobRunner({ store, historyKey: SYNC_HISTORY_KEY, historyLimit: HISTORY_LIMIT, retryDelayMs, onUpdate: setLive }),
    [store, retryDelayMs],
  );
  const history = useApi(() => runner.history(), [runner, version]);
  const running = starting || (live !== null && live.status !== 'success' && live.status !== 'failed');
  const run = useCallback(async (): Promise<JobRun | null> => {
    if (inFlight.current) return null;
    inFlight.current = true;
    const token = lifetime();
    setStarting(true);
    setLive(null);
    try {
      const runIndex = (await runner.history()).length + 1;
      const result = await runner.execute({
        id: SYNC_JOB_ID,
        label: SYNC_JOB_ID,
        maxRetries: SYNC_MAX_RETRIES,
        signal: token,
        run: async ({ attempt }) => {
          try {
            return await callApi<SyncResult>(api, `POST ${API}/sync`, { runIndex, attempt });
          } catch (e) {
            // 이력에는 화면에서 번역할 오류 코드만 남긴다(핸들러 메시지는 저장·표시하지 않음).
            throw new Error(errorCode(e));
          }
        },
      });
      if (token.aborted) {
        // 중단된 실행은 JobRunner 가 마지막 상태를 내보내지 않는다. running 에 남지 않게 비운다.
        setLive(null);
        return null;
      }
      refresh();
      return result;
    } finally {
      inFlight.current = false;
      setStarting(false);
    }
  }, [runner, api, refresh, lifetime]);
  return { run, running, live, history };
}

export type SyncHandle = ReturnType<typeof useSync>;
