import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { EmptyState, ErrorState, LoadingState } from '@shared/components/StatusViews';
import { callApi } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, applyFilters, DEFAULT_FILTERS, type DatasetView, type Filters } from '../domain';
import { Campaigns } from './Campaigns';
import { FilterBar } from './FilterBar';
import { NewContent } from './NewContent';
import { Overview } from './Overview';
import { Pipeline } from './Pipeline';
import { Ranking } from './Ranking';
import { StaleBanner } from './StaleBanner';
import { usePipelineRunner } from './usePipelineRunner';
import { WeeklyReportView } from './WeeklyReport';

const TABS = ['overview', 'ranking', 'new-content', 'campaigns', 'pipeline', 'report'] as const;
type Tab = (typeof TABS)[number];
const FILTER_TABS: readonly Tab[] = ['overview', 'ranking', 'new-content', 'campaigns'];

/**
 * 탭 6개(개요·랭킹·신규 콘텐츠·프로모션·파이프라인·주간 리포트). 데이터셋은 한 번 받아 화면에서 필터·집계한다.
 * 탭은 왼쪽·오른쪽 화살표와 Home·End 로 이동, aria-controls 는 선택된 탭에만, 패널마다 화면 읽기용 h2(주간 리포트는 자체 h2).
 * 첫 조회 실패에서 "다시 시도" 로 회복하면 포커스를 탭 패널로 옮기고, 다시 읽기 실패는 마지막 데이터를 둔 채 알림을 보인다.
 */
export function RevenueAnalyticsApp() {
  const { t } = useI18n();
  const { api, version, seed } = useDemoWorld();
  const dataset = useApi(() => callApi<DatasetView>(api, `GET ${API}/dataset`), [api, version]);
  // 파이프라인 변경 요청의 처리 중 가드·중단 표시는 탭 바깥에 둔다(탭을 옮겨도 두 번째 업로드가 함께 돌지 않게).
  const pipeline = usePipelineRunner();
  const [tab, setTab] = useState<Tab>('overview');
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const panelRef = useRef<HTMLDivElement>(null);
  const focusPanel = useRef(false);
  useEffect(() => setFilters(DEFAULT_FILTERS), [seed]);
  const data = dataset.data;
  const filtered = useMemo(() => (data ? applyFilters(data.rows, data.catalog, filters) : []), [data, filters]);

  useEffect(() => {
    if (focusPanel.current && data !== undefined && panelRef.current) {
      focusPanel.current = false;
      panelRef.current.focus();
    }
  });

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.indexOf(tab);
    const next =
      e.key === 'ArrowRight'
        ? TABS[(i + 1) % TABS.length]
        : e.key === 'ArrowLeft'
          ? TABS[(i + TABS.length - 1) % TABS.length]
          : e.key === 'Home'
            ? TABS[0]
            : e.key === 'End'
              ? TABS[TABS.length - 1]
              : null;
    if (!next) return;
    e.preventDefault();
    setTab(next);
    document.getElementById(`ra-tab-${next}`)?.focus();
  };

  const retryFirst = () => {
    focusPanel.current = true;
    dataset.retry();
  };

  const body = () => {
    if (tab === 'pipeline') return <Pipeline runner={pipeline} />;
    if (data === undefined) return dataset.status === 'error' ? <ErrorState onRetry={retryFirst} /> : <LoadingState />;
    if (data.asOf === null) return <EmptyState title={t('revenueAnalytics.emptyTitle')} body={t('revenueAnalytics.emptyBody')} />;
    const { catalog, asOf, latestIngest, pendingDays } = data;
    switch (tab) {
      case 'overview':
        return <Overview rows={filtered} catalog={catalog} asOf={asOf} period={filters.period} latestIngest={latestIngest} pendingDays={pendingDays} />;
      case 'ranking':
        return <Ranking rows={filtered} catalog={catalog} asOf={asOf} period={filters.period} seed={seed} />;
      case 'new-content':
        return <NewContent rows={filtered} catalog={catalog} asOf={asOf} />;
      case 'campaigns':
        return <Campaigns rows={data.rows} catalog={catalog} asOf={asOf} filters={filters} />;
      default:
        return <WeeklyReportView rows={data.rows} catalog={catalog} asOf={asOf} latestIngest={latestIngest} seed={seed} />;
    }
  };

  const stale = tab !== 'pipeline' && dataset.status === 'error' && data !== undefined;
  return (
    <div className="ra">
      <div role="tablist" aria-label={t('revenueAnalytics.tabsLabel')} className="ra-tabs">
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`ra-tab-${k}`}
            aria-controls={tab === k ? `ra-panel-${k}` : undefined}
            aria-selected={tab === k}
            tabIndex={tab === k ? 0 : -1}
            onClick={() => setTab(k)}
            onKeyDown={onTabKey}
          >
            {t(`revenueAnalytics.tabs.${k}`)}
          </button>
        ))}
      </div>
      {stale && <StaleBanner onRetry={dataset.retry} />}
      {FILTER_TABS.includes(tab) && data?.asOf && <FilterBar catalog={data.catalog} value={filters} onChange={setFilters} />}
      <div role="tabpanel" id={`ra-panel-${tab}`} aria-labelledby={`ra-tab-${tab}`} className="ra-panel" tabIndex={-1} ref={panelRef}>
        {tab !== 'report' && <h2 className="sr-only">{t(`revenueAnalytics.tabs.${tab}`)}</h2>}
        {body()}
      </div>
    </div>
  );
}
