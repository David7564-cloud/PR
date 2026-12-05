import { DataTable, type Column } from '@shared/components/DataTable';
import { ErrorState } from '@shared/components/StatusViews';
import type { JobRun } from '@shared/engine/job-runner';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { SyncResult } from '../domain';
import { useReason } from './reason';
import { StaleBanner } from './StaleBanner';
import type { SyncHandle } from './useSync';

const importedOf = (r: JobRun): number | undefined => (r.status === 'success' ? (r.result as SyncResult | undefined)?.imported : undefined);
const lastError = (r: JobRun): string | undefined => [...r.attempts].reverse().find((a) => !a.ok)?.error;

/**
 * 동기화 실행 버튼, 진행 상태(항상 있는 aria-live 영역, 글자만 바뀜), 실행 이력 표. 실행 id 는 화면에 보이지 않는다.
 * 실행 중 버튼은 disabled 대신 aria-disabled(포커스 유지) + 클릭 무시.
 */
export function SyncPanel({ sync, onRun }: { sync: SyncHandle; onRun: () => void }) {
  const { t, lang } = useI18n();
  const reason = useReason();
  const locale = lang === 'ko' ? 'ko-KR' : 'en-US';
  const start = () => {
    if (!sync.running) onRun();
  };
  // 진행 중에는 지금 하고 있는 시도 번호(완료 수 + 1)를, 끝나면 시도한 횟수를 보인다.
  const live = sync.live;
  const liveText = live
    ? `${t(`launchCalendar.sync.status.${live.status}`)} · ${t('launchCalendar.sync.attempts', {
        count: live.status === 'running' || live.status === 'queued' ? live.attempts.length + 1 : live.attempts.length,
      })}`
    : sync.running
      ? `${t('launchCalendar.sync.status.running')} · ${t('launchCalendar.sync.attempts', { count: 1 })}`
      : '';
  const columns: Column<JobRun>[] = [
    { key: 'createdAt', header: t('launchCalendar.sync.startedAt'), sortValue: (r) => r.createdAt, render: (r) => new Date(r.createdAt).toLocaleString(locale) },
    {
      key: 'status',
      header: t('launchCalendar.sync.statusLabel'),
      sortValue: (r) => r.status,
      render: (r) => <span data-status={r.status}>{t(`launchCalendar.sync.status.${r.status}`)}</span>,
    },
    { key: 'attempts', header: t('launchCalendar.sync.attemptsHeader'), align: 'right', sortValue: (r) => r.attempts.length, render: (r) => r.attempts.length },
    { key: 'imported', header: t('launchCalendar.sync.imported'), align: 'right', render: (r) => importedOf(r) ?? '—' },
    {
      key: 'error',
      header: t('launchCalendar.sync.error'),
      render: (r) => {
        const code = lastError(r);
        return code ? reason(code) : '—';
      },
    },
    {
      key: 'action',
      header: t('launchCalendar.sync.action'),
      render: (r) =>
        r.status === 'failed' ? (
          <button type="button" className="lc-link" aria-disabled={sync.running} onClick={start}>
            {t('launchCalendar.sync.retryRun')}
          </button>
        ) : null,
    },
  ];
  return (
    <section className="lc-sync panel" aria-labelledby="lc-sync-h">
      <div className="lc-sync-head">
        <h3 id="lc-sync-h">{t('launchCalendar.sync.title')}</h3>
        <button type="button" className="btn" aria-disabled={sync.running} onClick={start}>
          {sync.running ? t('launchCalendar.sync.running') : t('launchCalendar.sync.run')}
        </button>
      </div>
      <p data-testid="lc-sync-live" className="lc-live" role="status" aria-live="polite">
        {liveText}
      </p>
      {sync.history.status === 'error' && sync.history.data !== undefined && <StaleBanner onRetry={sync.history.retry} />}
      {sync.history.status === 'error' && sync.history.data === undefined ? (
        <ErrorState onRetry={sync.history.retry} />
      ) : (
        <DataTable
          caption={t('launchCalendar.sync.historyCaption')}
          columns={columns}
          rows={sync.history.data ?? []}
          rowKey={(r) => r.id}
          initialSort={{ key: 'createdAt', dir: 'desc' }}
          empty={<p className="muted">{t('launchCalendar.sync.empty')}</p>}
        />
      )}
    </section>
  );
}
