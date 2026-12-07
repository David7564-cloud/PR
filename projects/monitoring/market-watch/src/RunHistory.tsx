import { DataTable, type Column } from '@shared/components/DataTable';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { HistoryRow } from '../domain';
import { fmtClock, fmtTime } from './format';
import { useReason } from './reason';

/** 세 작업의 실행 기록 + 회차 누락 행(최신순). 시도별 가상 시각으로 백오프 간격이 보인다. */
export function RunHistory({ rows }: { rows: HistoryRow[] }) {
  const { t } = useI18n();
  const reason = useReason();
  const attempts = (r: HistoryRow) =>
    r.attempts.length === 0
      ? '-'
      : `${r.attempts.length} · ${r.attempts.map((a) => `${fmtClock(a.startedAt)} ${a.ok ? t('marketWatch.history.ok') : t('marketWatch.history.fail')}`).join(' → ')}`;
  const columns: Column<HistoryRow>[] = [
    { key: 'at', header: t('marketWatch.history.at'), sortValue: (r) => r.at, render: (r) => fmtTime(r.at) },
    { key: 'job', header: t('marketWatch.history.job'), sortValue: (r) => r.jobId, render: (r) => t(`marketWatch.jobs.${r.jobId}`) },
    { key: 'slot', header: t('marketWatch.history.slot'), sortValue: (r) => r.slot },
    {
      key: 'status',
      header: t('marketWatch.history.status'),
      sortValue: (r) => r.status,
      render: (r) => <span className={`mw-state mw-state-${r.status}`}>{t(`marketWatch.health.slot.${r.status}`)}</span>,
    },
    { key: 'attempts', header: t('marketWatch.history.attempts'), render: attempts },
    { key: 'error', header: t('marketWatch.history.error'), render: (r) => (r.error ? reason(r.error) : '-') },
  ];
  return (
    <DataTable
      caption={t('marketWatch.auto.historyCaption')}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.key}
      initialSort={{ key: 'at', dir: 'desc' }}
      empty={<p className="muted">{t('marketWatch.history.empty')}</p>}
    />
  );
}
