import { useEffect, useRef } from 'react';
import { DataTable, type Column } from '@shared/components/DataTable';
import { EmptyState, ErrorState, LoadingState } from '@shared/components/StatusViews';
import { callApi } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, type WatchData, type WatchRank, type WatchRow } from '../domain';
import { deltaText } from './format';
import { JudgementCell } from './JudgementCell';
import { StaleBanner } from './StaleBanner';
import type { MarketActions } from './useMarketActions';

/** 삭제 뒤 포커스를 둘 곳: 그 항목의 삭제 버튼, 또는 화면 자체(목록이 비었을 때). */
type FocusTarget = { itemId: string } | 'root';

/**
 * 관심 콘텐츠의 채널별 최신 순위와 이전 수집일 대비 변동. 정렬 없는 표(열 머리글이 글자 그대로).
 * 삭제는 앱의 실행기(actions)를 쓴다: 처리 중 버튼은 aria-disabled + 클릭 무시. 삭제 뒤 포커스는 다음(없으면 앞) 항목의
 * 삭제 버튼, 목록이 비면 화면. 다시 읽기 실패는 마지막 목록을 둔 채 알림, 첫 조회 실패에서 회복하면 화면으로 포커스.
 */
export function WatchlistView({ actions }: { actions: MarketActions }) {
  const { t } = useI18n();
  const { api, version } = useDemoWorld();
  const watch = useApi(() => callApi<WatchData>(api, `GET ${API}/watchlist`), [api, version]);
  const lifetime = useLifetime(api);
  const rootRef = useRef<HTMLDivElement>(null);
  const focusTarget = useRef<FocusTarget | null>(null);
  const data = watch.data;

  useEffect(() => {
    const target = focusTarget.current;
    const root = rootRef.current;
    if (!target || data === undefined || !root || watch.status === 'loading') return;
    if (target === 'root') {
      focusTarget.current = null;
      root.focus();
      return;
    }
    // 다시 읽은 목록에 대상이 있으면 그 삭제 버튼, 없으면(그 사이 바뀜) 화면으로.
    focusTarget.current = null;
    const btn = [...root.querySelectorAll<HTMLElement>('[data-remove]')].find((b) => b.dataset.remove === target.itemId) ?? null;
    (btn ?? root).focus();
  });

  if (data === undefined) {
    if (watch.status !== 'error') return <LoadingState />;
    return (
      <ErrorState
        onRetry={() => {
          focusTarget.current = 'root';
          watch.retry();
        }}
      />
    );
  }

  const remove = (row: WatchRow) => {
    if (actions.watchInFlight(row.itemId)) return;
    const i = data.items.findIndex((x) => x.itemId === row.itemId);
    const next = data.items[i + 1] ?? data.items[i - 1];
    const token = lifetime();
    void actions.removeWatch(
      { itemId: row.itemId, name: row.name },
      {
        onDone: () => {
          if (!token.aborted) focusTarget.current = next ? { itemId: next.itemId } : 'root';
        },
      },
    );
  };

  const rankText = (r: WatchRank) =>
    r.rank === null ? t('marketWatch.watch.outOfChart') : r.delta ? `#${r.rank} ${deltaText(t, r.delta)}` : `#${r.rank}`;
  const columns: Column<WatchRow>[] = [
    { key: 'name', header: t('marketWatch.cols.name'), render: (r) => r.name },
    { key: 'judgement', header: t('marketWatch.cols.judgement'), render: (r) => <JudgementCell match={r.match} /> },
    ...data.channels.map(
      (c, i): Column<WatchRow> => ({ key: `ch-${c.id}`, header: c.name, align: 'right', render: (r) => rankText(r.ranks[i]) }),
    ),
    {
      key: 'actions',
      header: t('marketWatch.watch.actions'),
      render: (r) => (
        <button
          type="button"
          className="mw-link"
          data-remove={r.itemId}
          aria-disabled={actions.watchBusy.has(r.itemId) || undefined}
          aria-label={t('marketWatch.watch.removeLabel', { name: r.name })}
          onClick={() => remove(r)}
        >
          {t('marketWatch.watch.remove')}
        </button>
      ),
    },
  ];
  return (
    <div className="mw-watch" data-testid="mw-watch" tabIndex={-1} ref={rootRef}>
      {watch.status === 'error' && <StaleBanner onRetry={watch.retry} />}
      {data.items.length === 0 ? (
        <EmptyState title={t('marketWatch.watch.emptyTitle')} body={t('marketWatch.watch.emptyBody')} />
      ) : (
        <>
          <p className="muted">{t('marketWatch.watch.count', { count: data.items.length, limit: data.limit })}</p>
          <DataTable caption={t('marketWatch.watch.caption', { date: data.date ?? '-' })} columns={columns} rows={data.items} rowKey={(r) => r.itemId} />
        </>
      )}
    </div>
  );
}
