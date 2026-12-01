import { useEffect, useRef, useState } from 'react';
import { useToast } from '@shared/components/Toast';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, type JobId, type RunResponse } from '../domain';
import { useReason } from './reason';

export interface WatchTarget { itemId: string; name: string }
export interface ActionOptions {
  /** 성공했고 중단되지 않았을 때 부른다(포커스 이동 등 화면 쪽 후처리). */
  onDone?: () => void;
}

export interface MarketActions {
  /** 관심 추가·해제를 처리 중인 항목 id(화면 표시용). */
  watchBusy: ReadonlySet<string>;
  /** 그 항목을 지금 처리 중인지(동기 확인, 두 번 보내기 방지용). */
  watchInFlight: (itemId: string) => boolean;
  addWatch: (item: WatchTarget, o?: ActionOptions) => Promise<void>;
  removeWatch: (item: WatchTarget, o?: ActionOptions) => Promise<void>;
  /** 실행 중인 작업(화면 표시용). 한 번에 하나만 실행한다. */
  jobBusy: JobId | null;
  /** 지금 작업을 실행 중인지(동기 확인). */
  jobInFlight: () => boolean;
  /** 실행 중 진행 알림 문구(화면 읽기용 role=status 영역에 쓴다). 화면을 떠났다 돌아와도 남고, 끝나면 비운다(결과는 토스트가 알림). */
  jobLive: string;
  /** 작업 실행. 응답을 받았으면(성공·실패 실행 모두) onDone 을 부른다. */
  runJob: (jobId: JobId, o?: ActionOptions) => Promise<void>;
}

/**
 * 화면의 변경 요청 실행기. 탭 전환으로 화면이 사라져도 처리 중 가드·진행 알림이 남도록 앱(탭 바깥)에 둔다.
 * 키트 `useLifetime(api)` 로 중단을 확인한다: 시드·시나리오·초기화로 API 가 바뀌거나 앱을 떠난 뒤 도착한 응답은
 * 이전 세계의 것이므로 토스트·다시 읽기·후처리(포커스) 없이 버리고, 처리 중 가드는 새 세계에서 풀어 준다.
 * 가드는 성공·실패·중단과 관계없이 항상 풀린다.
 */
export function useMarketActions(): MarketActions {
  const { t } = useI18n();
  const { api, refresh } = useDemoWorld();
  const toast = useToast();
  const reason = useReason();
  const lifetime = useLifetime(api);
  const watchRef = useRef(new Set<string>());
  const [watchBusy, setWatchBusy] = useState<ReadonlySet<string>>(new Set());
  const jobRef = useRef<object | null>(null);
  const [jobBusy, setJobBusy] = useState<JobId | null>(null);
  const [jobLive, setJobLive] = useState('');
  useEffect(
    () => () => {
      // API 가 바뀌면 이전 세계의 처리 중 표시를 버린다(늦게 끝난 요청의 finally 는 새 가드를 건드리지 않는다).
      watchRef.current = new Set();
      setWatchBusy(new Set());
      jobRef.current = null;
      setJobBusy(null);
      setJobLive('');
    },
    [api],
  );

  async function watchOp(item: WatchTarget, o: ActionOptions | undefined, task: () => Promise<unknown>, success: string): Promise<void> {
    const set = watchRef.current;
    if (set.has(item.itemId)) return;
    set.add(item.itemId);
    setWatchBusy(new Set(set));
    const token = lifetime();
    try {
      await task();
      if (token.aborted) return;
      toast.show(success, 'success');
      o?.onDone?.();
      refresh();
    } catch (e) {
      if (token.aborted) return;
      toast.show(t('marketWatch.actionFailed', { reason: reason(errorCode(e)) }), 'error');
    } finally {
      set.delete(item.itemId);
      if (watchRef.current === set) setWatchBusy(new Set(set));
    }
  }

  async function runJob(jobId: JobId, o?: ActionOptions): Promise<void> {
    if (jobRef.current) return;
    const op = {};
    jobRef.current = op;
    const token = lifetime();
    const job = t(`marketWatch.jobs.${jobId}`);
    setJobBusy(jobId);
    setJobLive(t('marketWatch.auto.liveRunning', { job }));
    try {
      const { runs } = await callApi<RunResponse>(api, `POST ${API}/jobs/${jobId}/run`);
      if (token.aborted) return;
      const main = runs[0];
      const count = main.attempts.length;
      if (main.status === 'success') {
        toast.show(t('marketWatch.auto.runOk', { job, count }), 'success');
      } else {
        // 마지막 실패 시도의 사유를 함께 보인다. 수집 안 된 회차는 다시 실행해도 같으므로 수집을 먼저 하라고 안내한다.
        const code = [...main.attempts].reverse().find((a) => !a.ok)?.error;
        const key = code === 'NOT_COLLECTED' ? 'marketWatch.auto.runNeedsCollect' : 'marketWatch.auto.runFailedReason';
        toast.show(t(key, { job, count, reason: reason(code) }), 'error');
      }
      o?.onDone?.();
      refresh();
    } catch (e) {
      if (token.aborted) return;
      toast.show(t('marketWatch.actionFailed', { reason: reason(errorCode(e)) }), 'error');
      // 라우터 타임아웃은 핸들러 전에 나지만, 그 밖의 실패는 이력이 바뀌었을 수 있어 다시 읽는다.
      refresh();
    } finally {
      if (jobRef.current === op) {
        jobRef.current = null;
        setJobBusy(null);
        // 결과는 토스트(role=status)가 한 번 알린다. 진행 알림은 비워 같은 내용을 두 번 읽지 않게 한다.
        setJobLive('');
      }
    }
  }

  return {
    watchBusy,
    watchInFlight: (itemId) => watchRef.current.has(itemId),
    addWatch: (item, o) =>
      watchOp(item, o, () => callApi(api, `POST ${API}/watchlist`, { itemId: item.itemId, name: item.name }), t('marketWatch.watch.added', { name: item.name })),
    removeWatch: (item, o) =>
      watchOp(item, o, () => callApi(api, `DELETE ${API}/watchlist/${encodeURIComponent(item.itemId)}`), t('marketWatch.watch.removed')),
    jobBusy,
    jobInFlight: () => jobRef.current !== null,
    jobLive,
    runJob,
  };
}
