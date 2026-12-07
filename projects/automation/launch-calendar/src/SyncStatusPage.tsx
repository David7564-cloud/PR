import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ErrorState, LoadingState } from '@shared/components/StatusViews';
import type { ToastKind } from '@shared/components/Toast';
import { errorCode } from '@shared/demo-kit/callApi';
import { useApi } from '@shared/demo-kit/useApi';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { useI18n } from '@shared/i18n/I18nProvider';
import {
  API,
  type ApprovalInput, type Card, type FeedSource, type FieldDef, type InboxItem, type JobId, type JobRunRecord, type JobsData, type JobView, type PartnerRef,
} from '../domain';
import type { Call } from './call';
import { Inbox } from './Inbox';
import { timeText } from './labels';
import { useReason } from './reason';
import { StaleBanner } from './StaleBanner';

interface InboxData {
  items: InboxItem[];
  pending: Record<FeedSource, number>;
}

const COLS = ['job', 'every', 'last', 'result', 'next', 'health', 'run'] as const;
/** 요청이 라우터에서 끊긴 오류(잡 상태를 바꾸기 전). 잡 자체의 실패 주입과 달리 다시 보내도 된다. */
const ROUTER_FAILURE = 'SIMULATED_TIMEOUT';

/** 다음 실행 시각이 가상 시계보다 앞이면 지연. */
export const isOverdue = (job: Pick<JobView, 'nextAt'>, clock: string): boolean => Date.parse(job.nextAt) < Date.parse(clock);

export interface SyncStatusPageProps {
  call: Call;
  /** 데모 세계(API 인스턴스)가 바뀌면 달라지는 값. 바뀌면 다시 읽고, 그 전 요청의 응답은 버리며 실행 중 표시를 지운다. */
  worldKey: unknown;
  /** 바뀌면 다시 읽기만 한다(진행 중인 실행은 그대로 둔다). 앱은 보드 버전을 넘긴다. */
  reloadKey?: unknown;
  cards: readonly Card[];
  fields: readonly FieldDef[];
  /** 파트너 국가(검토 대화상자의 빈 국가 채움 미리보기용). */
  partners?: readonly PartnerRef[];
  notify: (message: string, kind?: ToastKind) => void;
  /** 승인으로 카드가 생기거나 바뀌었다. 앱은 보드를 다시 읽는다. */
  onCardsChanged: () => void;
}

/** 동기화 현황: 잡 5개(수동 실행·배지·최근 기록)와 자동수집 수신함. */
export function SyncStatusPage({ call, worldKey, reloadKey, cards, fields, partners = [], notify, onCardsChanged }: SyncStatusPageProps) {
  const { t } = useI18n();
  const reason = useReason();
  const id = useId();
  const lifetime = useLifetime(worldKey);
  const [tick, setTick] = useState(0);
  const [running, setRunning] = useState<JobId | null>(null);
  /** 진행 중인 실행(누른 즉시 막으려고 ref 로도 둔다)과 실행 회차(세계가 바뀌면 늘려 이전 실행의 정리를 무시한다). */
  const runningRef = useRef<JobId | null>(null);
  const runSeq = useRef(0);
  /** 실행 요청이 라우터에서 끊긴 잡. 잡 기록은 그대로라 다시 시도를 보인다. */
  const [lost, setLost] = useState<JobId | null>(null);
  /** 실행 응답에 담겨 온 잡 목록. 뒤이은 다시 읽기가 성공하면 그 값으로 바꾼다. */
  const [fromRun, setFromRun] = useState<JobsData | null>(null);
  const runButtons = useRef(new Map<JobId, HTMLButtonElement>());
  /** 다시 시도가 성공해 알림이 사라질 때 포커스를 옮길 잡의 실행 버튼. */
  const refocus = useRef<JobId | null>(null);
  const jobs = useApi(() => call<JobsData>(`GET ${API}/jobs`), [call, worldKey, reloadKey, tick]);
  const inbox = useApi(() => call<InboxData>(`GET ${API}/inbox`), [call, worldKey, reloadKey, tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  const j = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.jobs.${key}`, vars);
  const name = (jobId: string) => j(`names.${jobId}`);
  const result = (run: JobRunRecord): string =>
    run.status === 'success'
      ? j('success', { change: run.change ? j(`changes.${run.change.kind}`, { count: run.change.count }) : t('launchCalendar.none') })
      : j('failed', { reason: reason(run.error ?? undefined), attempts: run.attempts });
  const fail = (e: unknown) => notify(t('launchCalendar.actionFailed', { reason: reason(errorCode(e)) }), 'error');

  // 세계가 바뀌면 이전 세계의 실행 표시·다시 시도·실행 응답을 지운다(그 응답은 lifetime 으로 버린다).
  useEffect(() => {
    runSeq.current += 1;
    runningRef.current = null;
    setRunning(null);
    setLost(null);
    setFromRun(null);
  }, [worldKey]);

  // 다시 읽기가 성공하면 실행 응답 대신 읽은 값을 보인다.
  useEffect(() => {
    setFromRun(null);
  }, [jobs.data]);

  useEffect(() => {
    const target = refocus.current;
    if (target === null || lost === target) return;
    refocus.current = null;
    const active = document.activeElement;
    if (!active || active === document.body || !active.isConnected) runButtons.current.get(target)?.focus();
  }, [lost]);

  const clearLost = (jobId: JobId) => {
    refocus.current = jobId;
    setLost((prev) => (prev === jobId ? null : prev));
  };

  const runJob = async (jobId: JobId) => {
    if (runningRef.current !== null) return;
    const token = lifetime();
    const mine = ++runSeq.current;
    runningRef.current = jobId;
    setRunning(jobId);
    try {
      // 잡 자체의 실패(시도 3회 모두 실패)는 기록으로 돌아온다. 화면은 다시 시도하지 않는다.
      const res = await call<{ run: JobRunRecord; jobs: JobsData }>(`POST ${API}/jobs/${jobId}/run`);
      if (token.aborted) return;
      clearLost(jobId);
      setFromRun(res.jobs);
      notify(t('launchCalendar.jobRun', { job: name(jobId), result: result(res.run) }), res.run.status === 'success' ? 'success' : 'error');
      reload();
    } catch (e) {
      if (token.aborted) return;
      if (errorCode(e) === ROUTER_FAILURE) setLost(jobId);
      else {
        clearLost(jobId);
        fail(e);
      }
    } finally {
      if (runSeq.current === mine) {
        runningRef.current = null;
        setRunning(null);
      }
    }
  };

  const itemAction = (path: 'extract' | 'reject') => async (item: InboxItem) => {
    const token = lifetime();
    try {
      await call(`POST ${API}/inbox/${item.id}/${path}`);
      if (!token.aborted) reload();
      return true;
    } catch (e) {
      if (!token.aborted) {
        fail(e);
        reload();
      }
      return false;
    }
  };

  const approve = async (item: InboxItem, input: ApprovalInput) => {
    const token = lifetime();
    try {
      await call(`POST ${API}/inbox/${item.id}/approve`, input);
    } catch (e) {
      // 실패해도 항목 상태가 바뀌었을 수 있어(다른 곳에서 처리됨 등) 다시 읽는다. 오류는 검토 대화상자가 보인다.
      if (!token.aborted) reload();
      throw e;
    }
    if (token.aborted) return;
    notify(t('launchCalendar.inbox.approvedToast'), 'success');
    reload();
    onCardsChanged();
  };

  const health = (job: JobView) => {
    if (job.health === 'failing') return <span className="badge lc-health is-failing">{j('health.failing', { count: job.failures })}</span>;
    if (job.health === 'stalled') {
      return (
        <span className="badge lc-health is-stalled">
          <span aria-hidden="true">! </span>
          {j('health.stalled')}
        </span>
      );
    }
    return <span className="badge lc-health is-ok">{j('health.ok')}</span>;
  };

  const shown = fromRun ?? jobs.data;
  const stale = (jobs.status === 'error' && jobs.data !== undefined) || (inbox.status === 'error' && inbox.data !== undefined);

  return (
    <section className="lc-sync" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{t('launchCalendar.sync.title')}</h2>
      <p className="muted">{t('launchCalendar.sync.intro')}</p>
      {stale && <StaleBanner onRetry={reload} />}
      <p className="sr-only" role="status" data-testid="lc-run-status">
        {running !== null ? `${j('running')}: ${name(running)}` : ''}
      </p>
      {shown === undefined ? (
        jobs.status === 'error' ? <ErrorState onRetry={jobs.retry} /> : <LoadingState />
      ) : (
        <>
          <p className="muted">{j('clock', { clock: timeText(shown.clock) })}</p>
          {lost && (
            <div role="alert" className="lc-form-failure lc-job-lost">
              <span>{j('lost', { job: name(lost), reason: reason(ROUTER_FAILURE) })}</span>{' '}
              <button type="button" className="btn btn-ghost" aria-disabled={running !== null || undefined} onClick={() => void runJob(lost)}>
                {j('retry', { job: name(lost) })}
              </button>
            </div>
          )}
          <div className="table-wrap">
            <table className="data-table lc-jobs">
              <caption>{j('caption')}</caption>
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c} scope="col">
                      {j(`cols.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.jobs.map((job) => {
                  const overdue = isOverdue(job, shown.clock);
                  return (
                    <tr key={job.id} data-testid="lc-job" data-job-id={job.id} data-health={job.health} data-overdue={overdue ? 'true' : undefined}>
                      <th scope="row">{name(job.id)}</th>
                      <td>{j('every', { hours: job.everyHours })}</td>
                      <td className="lc-nowrap">{job.last ? timeText(job.last.at) : j('never')}</td>
                      <td>{job.last ? result(job.last) : t('launchCalendar.none')}</td>
                      <td className="lc-nowrap">
                        {timeText(job.nextAt)}
                        {overdue && (
                          <>
                            {' '}
                            <span className="badge lc-overdue">{j('overdue')}</span>
                          </>
                        )}
                      </td>
                      <td>{health(job)}</td>
                      <td>
                        <button
                          ref={(el) => {
                            if (el) runButtons.current.set(job.id, el);
                            else runButtons.current.delete(job.id);
                          }}
                          type="button"
                          className="btn btn-ghost"
                          aria-label={j('runLabel', { job: name(job.id) })}
                          aria-disabled={running !== null || undefined}
                          aria-busy={running === job.id || undefined}
                          onClick={() => void runJob(job.id)}
                        >
                          {running === job.id ? j('running') : j('run')}
                        </button>
                        {job.recent.length > 0 && (
                          <details className="lc-runs">
                            <summary>{j('recent', { count: job.recent.length })}</summary>
                            <ol>
                              {job.recent.map((r) => (
                                <li key={r.id}>{`${timeText(r.at)} ${result(r)}`}</li>
                              ))}
                            </ol>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted lc-legend">{t('launchCalendar.sync.legend')}</p>
        </>
      )}
      {inbox.data === undefined ? (
        inbox.status === 'error' ? <ErrorState onRetry={inbox.retry} /> : <LoadingState />
      ) : (
        <Inbox
          items={inbox.data.items}
          pending={inbox.data.pending}
          cards={cards}
          fields={fields}
          partners={partners}
          onExtract={itemAction('extract')}
          onApprove={approve}
          onReject={itemAction('reject')}
        />
      )}
    </section>
  );
}
