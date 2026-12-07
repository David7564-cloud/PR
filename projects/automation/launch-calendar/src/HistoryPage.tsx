import { useId, useState } from 'react';
import { ErrorState, LoadingState } from '@shared/components/StatusViews';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, type FieldDef, type HistoryAction, type HistoryEntry } from '../domain';
import type { Call } from './call';
import { HistoryList } from './HistoryList';
import { StaleBanner } from './StaleBanner';

const ACTIONS: readonly HistoryAction[] = ['create', 'update', 'delete', 'merge', 'restore'];

export interface HistoryPageProps {
  call: Call;
  /** 바뀌면 다시 읽는다(앱은 데모 세계·보드가 바뀔 때마다 바꾼다). */
  reloadKey: unknown;
  fields: readonly FieldDef[];
}

/** 전체 변경 이력. 작업 종류와 카드 이름으로 거른다. 다시 읽기에 실패하면 이전 목록을 두고 StaleBanner 를 보인다. */
export function HistoryPage({ call, reloadKey, fields }: HistoryPageProps) {
  const { t } = useI18n();
  const id = useId();
  const [action, setAction] = useState<HistoryAction | 'all'>('all');
  const [search, setSearch] = useState('');
  const history = useApi(() => call<HistoryEntry[]>(`GET ${API}/history`), [call, reloadKey]);
  const h = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.historyPage.${key}`, vars);
  const q = search.trim().toLowerCase();
  const stale = history.status === 'error' && history.data !== undefined;
  const list = (history.data ?? []).filter((e) => (action === 'all' || e.action === action) && (q === '' || e.cardTitle.toLowerCase().includes(q)));
  return (
    <section className="lc-history-page" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{h('title')}</h2>
      <p className="muted">{h('intro')}</p>
      <div className="lc-toolbar">
        <label className="field">
          <span>{h('action')}</span>
          <select value={action} onChange={(e) => setAction(e.target.value as HistoryAction | 'all')}>
            <option value="all">{h('allActions')}</option>
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {t(`launchCalendar.history.actions.${a}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field lc-search">
          <span>{h('search')}</span>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <span className="muted" role="status">
          {history.data === undefined ? '' : h('count', { count: list.length })}
        </span>
      </div>
      {stale && <StaleBanner onRetry={history.retry} />}
      {history.data === undefined ? (
        history.status === 'error' ? <ErrorState onRetry={history.retry} /> : <LoadingState />
      ) : (
        <HistoryList entries={list} fields={fields} caption={h('caption')} showCard />
      )}
    </section>
  );
}
