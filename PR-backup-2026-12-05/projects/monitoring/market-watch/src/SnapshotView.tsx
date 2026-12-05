import { useEffect, useRef, useState } from 'react';
import { BarChart } from '@shared/components/charts';
import { DataTable, type Column } from '@shared/components/DataTable';
import { EmptyState, ErrorState, LoadingState } from '@shared/components/StatusViews';
import { callApi } from '@shared/demo-kit/callApi';
import { downloadCsv, toCsv } from '@shared/demo-kit/csv';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { MockApi } from '@shared/mock-api/router';
import { API, MW_ID, SNAPSHOT_CSV_COLUMNS, type SnapshotData, type SnapshotRow } from '../domain';
import type { Judgement } from '../match';
import { DiffPanel } from './DiffPanel';
import { deltaText } from './format';
import { JudgementCell } from './JudgementCell';
import { StaleBanner } from './StaleBanner';
import type { MarketActions } from './useMarketActions';

const JUDGEMENTS: readonly Judgement[] = ['carried', 'review', 'not-carried'];

interface Pick { api: MockApi | null; channel: string; date: string }

/**
 * 채널·수집일별 상위 100 스냅샷, 전일 대비 변동, 우리 채널 취급 판정, 관심 추가·해제, CSV.
 * 고른 채널·날짜는 API 인스턴스(시드·시나리오)에 묶어, 세계가 바뀌면 기본값(첫 채널·최신 수집일)으로 돌아간다.
 * 관심 추가·해제는 앱의 실행기(actions)를 쓴다: 처리 중 버튼은 aria-disabled + 클릭 무시.
 * 다시 읽기 실패는 마지막 표를 둔 채 알림, 첫 조회 실패에서 회복하면 화면으로 포커스를 옮긴다.
 */
export function SnapshotView({ actions }: { actions: MarketActions }) {
  const { t } = useI18n();
  const { api, version, seed } = useDemoWorld();
  const [pick, setPick] = useState<Pick>({ api: null, channel: '', date: '' });
  const sel = pick.api === api ? pick : { api, channel: '', date: '' };
  const params = new URLSearchParams();
  if (sel.channel) params.set('channel', sel.channel);
  if (sel.date) params.set('date', sel.date);
  const qs = params.toString();
  const snap = useApi(() => callApi<SnapshotData>(api, `GET ${API}/snapshot${qs ? `?${qs}` : ''}`), [api, version, qs]);
  const rootRef = useRef<HTMLDivElement>(null);
  const focusAfterLoad = useRef(false);
  useEffect(() => {
    if (focusAfterLoad.current && snap.data !== undefined && rootRef.current) {
      focusAfterLoad.current = false;
      rootRef.current.focus();
    }
  });

  const code = snap.status === 'error' ? snap.error?.code : undefined;
  // 고른 채널·날짜가 없어졌으면 기본값으로 되돌리고, 그 밖의 오류는 같은 조회를 다시 한다.
  const retry = code === 'NOT_COLLECTED' || code === 'NOT_FOUND' ? () => setPick({ api, channel: '', date: '' }) : snap.retry;
  if (snap.data === undefined) {
    if (snap.status !== 'error') return <LoadingState />;
    return (
      <ErrorState
        onRetry={() => {
          focusAfterLoad.current = true;
          retry();
        }}
      />
    );
  }
  const d = snap.data;

  const toggleWatch = (row: SnapshotRow) => {
    if (actions.watchInFlight(row.itemId)) return;
    const item = { itemId: row.itemId, name: row.name };
    void (row.watched ? actions.removeWatch(item) : actions.addWatch(item));
  };
  const exportCsv = () => {
    if (d.channel && d.date) downloadCsv(`${MW_ID}-${d.channel.id}-${d.date}-seed-${seed}.csv`, toCsv(d.rows, SNAPSHOT_CSV_COLUMNS));
  };
  const counts: Record<Judgement, number> = { carried: 0, review: 0, 'not-carried': 0 };
  for (const r of d.rows) counts[r.match.judgement] += 1;
  const columns: Column<SnapshotRow>[] = [
    { key: 'rank', header: t('marketWatch.cols.rank'), align: 'right', sortValue: (r) => r.rank },
    { key: 'name', header: t('marketWatch.cols.name'), sortValue: (r) => r.name },
    {
      key: 'change',
      header: t('marketWatch.cols.change'),
      align: 'right',
      sortValue: (r) => r.delta ?? (r.isNew ? 1000 : -1000),
      render: (r) =>
        r.isNew ? (
          <span className="mw-up">{t('marketWatch.change.new')}</span>
        ) : (
          <span className={r.delta !== null && r.delta > 0 ? 'mw-up' : r.delta !== null && r.delta < 0 ? 'mw-down' : undefined}>{deltaText(t, r.delta)}</span>
        ),
    },
    { key: 'judgement', header: t('marketWatch.cols.judgement'), sortValue: (r) => r.match.score, render: (r) => <JudgementCell match={r.match} /> },
    {
      key: 'watch',
      header: t('marketWatch.cols.watch'),
      render: (r) => (
        <button
          type="button"
          className="mw-link mw-watch-toggle"
          aria-pressed={r.watched}
          aria-disabled={actions.watchBusy.has(r.itemId) || undefined}
          aria-label={t('marketWatch.watchToggleLabel', { name: r.name })}
          onClick={() => toggleWatch(r)}
        >
          {t('marketWatch.watchToggle')}
        </button>
      ),
    },
  ];
  const compare =
    d.prevDate === null ? (
      <p className="muted">{t('marketWatch.noPrev')}</p>
    ) : d.gapDays !== null && d.gapDays > 1 ? (
      <p className="mw-warn">{t('marketWatch.gap', { date: d.prevDate, missing: d.gapDays - 1 })}</p>
    ) : (
      <p className="muted">{t('marketWatch.compareWith', { date: d.prevDate })}</p>
    );

  return (
    <div className="mw-snapshot" data-testid="mw-snapshot" tabIndex={-1} ref={rootRef}>
      {snap.status === 'error' && <StaleBanner onRetry={retry} />}
      <div className="mw-controls">
        <div className="mw-field">
          <label htmlFor="mw-channel">{t('marketWatch.channel')}</label>
          <select
            id="mw-channel"
            value={d.channel?.id ?? ''}
            disabled={d.channels.length === 0}
            onChange={(e) => setPick({ api, channel: e.target.value, date: sel.date })}
          >
            {d.channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="mw-field">
          <label htmlFor="mw-date">{t('marketWatch.date')}</label>
          <select
            id="mw-date"
            value={d.date ?? ''}
            disabled={d.dates.length === 0}
            onChange={(e) => setPick({ api, channel: sel.channel, date: e.target.value })}
          >
            {d.dates.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="btn btn-ghost" disabled={d.rows.length === 0} onClick={exportCsv}>
          {t('marketWatch.exportCsv')}
        </button>
      </div>
      {d.catalogStale && <p className="mw-warn">{t('marketWatch.catalogStale')}</p>}
      {d.rows.length === 0 ? (
        <EmptyState title={t('marketWatch.emptyTitle')} body={t('marketWatch.emptyBody')} />
      ) : (
        <>
          <p className="mw-legend muted">
            {t('marketWatch.legend', { match: d.thresholds.match.toFixed(2), review: d.thresholds.review.toFixed(2) })}
          </p>
          {compare}
          <DiffPanel diff={d.diff} />
          <BarChart
            title={t('marketWatch.judgeChart')}
            data={JUDGEMENTS.map((j) => ({ label: t(`marketWatch.judgement.${j}`), value: counts[j] }))}
            height={180}
            tableFormat={(v) => String(v)}
          />
          <DataTable
            caption={t('marketWatch.tableCaption', { channel: d.channel?.name ?? '', date: d.date ?? '' })}
            columns={columns}
            rows={d.rows}
            rowKey={(r) => r.itemId}
            initialSort={{ key: 'rank', dir: 'asc' }}
          />
        </>
      )}
    </div>
  );
}
