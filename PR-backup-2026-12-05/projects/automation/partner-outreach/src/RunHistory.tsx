import { DataTable, type Column } from '@shared/components/DataTable';
import { ErrorState } from '@shared/components/StatusViews';
import type { JobRun } from '@shared/engine/job-runner';
import { useI18n } from '@shared/i18n/I18nProvider';
import { nothingToSend, type CollectResult, type QueueResult } from '../domain';
import { useReason } from './reason';
import { StaleBanner } from './StaleBanner';
import { COLLECT_JOB, type RunsHandle } from './useRuns';

const lastError = (r: JobRun): string | undefined => [...r.attempts].reverse().find((a) => !a.ok)?.error;
const finished = (r: JobRun) => r.status === 'success' || r.status === 'failed';

/**
 * 수집·발송 큐 작업의 진행 상태 줄과 실행 이력 표. 후보 목록 API 가 실패해도 따로 남는다.
 * 화면 읽기 알림은 실행 중에만 글자가 있는 항상 있는 role=status 하나(결과는 화면의 토스트가 한 번 알린다).
 */
export function RunHistory({ runs }: { runs: RunsHandle }) {
  const { t, lang } = useI18n();
  const reason = useReason();
  const locale = lang === 'ko' ? 'ko-KR' : 'en-US';
  const jobName = (jobId: string) => t(`partnerOutreach.runs.jobs.${jobId}`);
  const liveText = (r: JobRun) =>
    t('partnerOutreach.runs.live', { job: jobName(r.jobId), status: t(`partnerOutreach.runs.status.${r.status}`), count: r.attempts.length });
  const summary = (r: JobRun): string => {
    if (r.status !== 'success' || r.result === undefined) return '—';
    if (r.jobId === COLLECT_JOB) {
      const x = r.result as CollectResult;
      return t('partnerOutreach.runs.collectSummary', { imported: x.imported, duplicates: x.duplicates });
    }
    const q = r.result as QueueResult;
    const nothing = nothingToSend(q);
    if (nothing) return t(nothing === 'empty-queue' ? 'partnerOutreach.runs.queueNothingEmpty' : 'partnerOutreach.runs.queueNothingCap');
    return q.dryRun
      ? t('partnerOutreach.runs.queueDrySummary', { count: q.planned.length })
      : t('partnerOutreach.runs.queueSummary', { delivered: q.delivered, bounced: q.bounced });
  };
  const columns: Column<JobRun>[] = [
    { key: 'createdAt', header: t('partnerOutreach.runs.startedAt'), sortValue: (r) => r.createdAt, render: (r) => new Date(r.createdAt).toLocaleString(locale) },
    { key: 'job', header: t('partnerOutreach.runs.job'), sortValue: (r) => r.jobId, render: (r) => jobName(r.jobId) },
    {
      key: 'status',
      header: t('partnerOutreach.runs.statusLabel'),
      sortValue: (r) => r.status,
      render: (r) => <span data-status={r.status}>{t(`partnerOutreach.runs.status.${r.status}`)}</span>,
    },
    { key: 'attempts', header: t('partnerOutreach.runs.attempts'), align: 'right', sortValue: (r) => r.attempts.length, render: (r) => r.attempts.length },
    { key: 'summary', header: t('partnerOutreach.runs.summary'), render: summary },
    {
      key: 'error',
      header: t('partnerOutreach.runs.error'),
      render: (r) => {
        const code = lastError(r);
        return code ? reason(code) : '—';
      },
    },
  ];
  const { history } = runs;
  return (
    <section className="po-runs panel" aria-labelledby="po-runs-h">
      <h2 id="po-runs-h">{t('partnerOutreach.runs.title')}</h2>
      <p className="sr-only" role="status" data-testid="po-run-status">
        {runs.live && !finished(runs.live) ? liveText(runs.live) : ''}
      </p>
      {runs.live && (
        <p className="muted" data-testid="po-run-live">
          {liveText(runs.live)}
        </p>
      )}
      {history.status === 'error' && history.data === undefined ? (
        <ErrorState onRetry={history.retry} />
      ) : (
        <>
          {history.status === 'error' && <StaleBanner onRetry={history.retry} testId="po-runs-stale" />}
          <DataTable
            caption={t('partnerOutreach.runs.caption')}
            columns={columns}
            rows={history.data ?? []}
            rowKey={(r) => r.id}
            initialSort={{ key: 'createdAt', dir: 'desc' }}
            empty={<p className="muted">{t('partnerOutreach.runs.empty')}</p>}
          />
        </>
      )}
    </section>
  );
}
