import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { EmptyState, ErrorState, LoadingState } from '@shared/components/StatusViews';
import { callApi } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, type DatasetView } from '../domain';
import { campaignsMatching } from '../insights';
import { Campaigns } from './Campaigns';
import { DailyTab } from './DailyTab';
import { FilterBar } from './FilterBar';
import { GeoTab } from './GeoTab';
import { KpiStrip } from './KpiStrip';
import { NewContent } from './NewContent';
import { OverviewTab } from './OverviewTab';
import { PartnersTab } from './PartnersTab';
import { PaymentsTab } from './PaymentsTab';
import { Pipeline } from './Pipeline';
import { StaleBanner } from './StaleBanner';
import { StatusLine } from './StatusLine';
import { ANALYSIS_TABS, TABS, useAnalysis, useViewState, type Tab } from './useFilters';
import { usePipelineRunner } from './usePipelineRunner';
import { WeeklyReportView } from './WeeklyReport';

/**
 * 탭 9개. 탭·기간·조건·단위는 주소(?) 에 저장해 새로고침·공유해도 같은 화면이 열린다.
 * 분석 탭 7개 위에는 기준일 줄·필터 바·KPI 6칸을 두고, 파이프라인·주간 리포트는 필터와 무관하다.
 * 탭은 왼쪽·오른쪽 화살표와 Home·End 로 이동, aria-controls 는 선택된 탭에만, 패널마다 화면 읽기용 h2(주간 리포트는 자체 h2).
 * 첫 조회 실패에서 "다시 시도" 로 회복하면 포커스를 탭 패널로 옮기고, 다시 읽기 실패는 마지막 데이터를 둔 채 알림을 보인다.
 */
export function RevenueAnalyticsApp() {
  const { t } = useI18n();
  const { api, version, seed } = useDemoWorld();
  const dataset = useApi(() => callApi<DatasetView>(api, `GET ${API}/dataset`), [api, version]);
  // 파이프라인 변경 요청의 처리 중 가드·중단 표시는 탭 바깥에 둔다(탭을 옮겨도 두 번째 업로드가 함께 돌지 않게).
  const pipeline = usePipelineRunner();
  const [view, setView] = useViewState();
  const tab = view.tab;
  const setTab = (next: Tab) => setView({ tab: next });
  const panelRef = useRef<HTMLDivElement>(null);
  const focusPanel = useRef(false);
  const data = dataset.data;
  const analysis = useAnalysis(data, view);
  const catalog = data?.catalog;
  // 탭을 그릴 때마다 새 객체를 만들지 않도록 분석 결과에 묶어 둔다.
  // 신규 콘텐츠는 기간이 아니라 공개일 기준이라 기간 밖 행(selected)과 조건에 맞는 콘텐츠만 넘긴다.
  const newContentCatalog = useMemo(
    () => (catalog && analysis ? { ...catalog, contents: catalog.contents.filter((c) => analysis.allowed === null || analysis.allowed.has(c.id)) } : null),
    [catalog, analysis],
  );
  const campaigns = useMemo(() => (catalog && analysis ? campaignsMatching(catalog, analysis.selection, analysis.idx) : []), [catalog, analysis]);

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
    if (data.asOf === null || analysis === null) return <EmptyState title={t('revenueAnalytics.emptyTitle')} body={t('revenueAnalytics.emptyBody')} />;
    const { catalog, asOf, latestIngest } = data;
    switch (tab) {
      case 'overview':
        return <OverviewTab analysis={analysis} catalog={catalog} />;
      case 'partners':
        return <PartnersTab analysis={analysis} catalog={catalog} seed={seed} basis={view.basis} onBasis={(basis) => setView({ basis })} />;
      case 'geo':
        return <GeoTab analysis={analysis} catalog={catalog} />;
      case 'payments':
        return <PaymentsTab analysis={analysis} catalog={catalog} />;
      case 'daily':
        return <DailyTab analysis={analysis} seed={seed} />;
      case 'new-content':
        return <NewContent rows={analysis.selected} catalog={newContentCatalog ?? catalog} asOf={asOf} />;
      case 'campaigns':
        return <Campaigns rows={data.rows} catalog={catalog} asOf={asOf} campaigns={campaigns} />;
      default:
        return <WeeklyReportView rows={data.rows} catalog={catalog} asOf={asOf} latestIngest={latestIngest} seed={seed} />;
    }
  };

  const stale = tab !== 'pipeline' && dataset.status === 'error' && data !== undefined;
  const asOf = data?.asOf ?? null;
  const head =
    ANALYSIS_TABS.includes(tab) && data && asOf && analysis ? (
      <div className="ra-head">
        <StatusLine asOf={asOf} latestIngest={data.latestIngest} pendingDays={data.pendingDays} />
        <FilterBar catalog={data.catalog} view={view} analysis={analysis} asOf={asOf} onChange={setView} />
        <KpiStrip kpis={analysis.kpis} prevTotal={analysis.prevTotal} />
      </div>
    ) : null;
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
      {head}
      <div role="tabpanel" id={`ra-panel-${tab}`} aria-labelledby={`ra-tab-${tab}`} className="ra-panel" tabIndex={-1} ref={panelRef}>
        {tab !== 'report' && <h2 className="sr-only">{t(`revenueAnalytics.tabs.${tab}`)}</h2>}
        {body()}
      </div>
    </div>
  );
}
