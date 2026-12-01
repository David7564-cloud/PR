import { useEffect, useRef } from 'react';
import { BarChart, LineChart } from '@shared/components/charts';
import { DataTable, type Column } from '@shared/components/DataTable';
import { EmptyState, ErrorState, LoadingState } from '@shared/components/StatusViews';
import { callApi } from '@shared/demo-kit/callApi';
import { downloadCsv, toCsv } from '@shared/demo-kit/csv';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, PL_ID, STATS_CSV_COLUMNS, statsCsvRows, type ManagerStat, type StatsData } from '../domain';
import { StaleBanner } from './StaleBanner';
import type { PlActions } from './usePlActions';

export interface TrafficResult { batch: number; visits: number; applications: number }

/** 가상 트래픽 한 묶음을 추가한다. 툴바 "데이터 추가"와 통계 화면 버튼이 함께 쓴다. */
export function simulateTraffic(api: Parameters<typeof callApi>[0]): Promise<TrafficResult> {
  return callApi<TrafficResult>(api, `POST ${API}/traffic`);
}

const percent = (rate: number | null, none: string) => (rate === null ? none : `${(rate * 100).toFixed(1)}%`);
/** 차트 데이터 표는 정확한 값(천 단위 구분 전체 숫자). */
const fullNumber = (v: number) => v.toLocaleString('en-US');

/**
 * 유입 통계: 담당자·일자·랜딩 언어별 방문과 신청 전환율, 가상 트래픽, CSV.
 * 트래픽 발생은 앱의 실행기(actions)로: 처리 중 버튼은 aria-disabled + 누름 무시, 결과는 토스트 하나.
 * 담당자가 없으면(전제 조건) 다시 시도 대신 "먼저 담당자를 등록하세요". 다시 읽기 실패는 마지막 통계 + StaleBanner,
 * 첫 조회 실패에서 회복하면 화면으로 포커스.
 */
export function Stats({ actions }: { actions: PlActions }) {
  const { t } = useI18n();
  const { api, version, seed } = useDemoWorld();
  const stats = useApi(() => callApi<StatsData>(api, `GET ${API}/stats`), [api, version]);
  const rootRef = useRef<HTMLDivElement>(null);
  const focusRoot = useRef(false);
  const none = t('partnerLanding.stats.none');
  const data = stats.data;

  useEffect(() => {
    if (!focusRoot.current || data === undefined || stats.status === 'loading') return;
    focusRoot.current = false;
    rootRef.current?.focus();
  });

  const simulate = () => {
    if (actions.inFlight()) return;
    void actions.run(async (ctx) => {
      const r = await ctx.send<TrafficResult>(`POST ${API}/traffic`);
      if (r.ok) ctx.notify(t('partnerLanding.stats.trafficAdded', { visits: r.data.visits, applications: r.data.applications }));
      else if (r.code === 'VALIDATION' && r.message === 'managers:none') ctx.notify(t('partnerLanding.stats.needManager'), 'info');
      else ctx.fail(r.code);
    });
  };
  const exportCsv = () => {
    if (data) downloadCsv(`${PL_ID}-stats-seed-${seed}.csv`, toCsv(statsCsvRows(data), STATS_CSV_COLUMNS));
  };

  const managerLabel = (m: ManagerStat) => {
    if (m.name) return m.name;
    if (!m.code) return t('partnerLanding.stats.direct');
    if (m.retired === true) return t('partnerLanding.stats.retiredCode');
    if (m.retired === false) return t('partnerLanding.stats.neverIssued');
    return t('partnerLanding.stats.unregistered');
  };
  const columns: Column<ManagerStat>[] = [
    { key: 'manager', header: t('partnerLanding.stats.colManager'), sortValue: managerLabel },
    { key: 'code', header: t('partnerLanding.stats.colCode'), render: (m) => (m.code ? <code>{m.code}</code> : none) },
    { key: 'visits', header: t('partnerLanding.stats.colVisits'), sortValue: (m) => m.visits, align: 'right' },
    { key: 'applications', header: t('partnerLanding.stats.colApplications'), sortValue: (m) => m.applications, align: 'right' },
    { key: 'rate', header: t('partnerLanding.stats.colRate'), sortValue: (m) => m.rate ?? -1, render: (m) => percent(m.rate, none), align: 'right' },
  ];

  const body = () => {
    if (data === undefined) {
      if (stats.status !== 'error') return <LoadingState />;
      return (
        <ErrorState
          onRetry={() => {
            focusRoot.current = true;
            stats.retry();
          }}
        />
      );
    }
    const st = data;
    if (st.totals.visits === 0 && st.totals.applications === 0) {
      return <EmptyState title={t('partnerLanding.stats.emptyTitle')} body={t('partnerLanding.stats.emptyBody')} />;
    }
    return (
      <>
        <p className="muted pl-small">{t('partnerLanding.stats.period', { from: st.from, to: st.today })}</p>
        <dl className="pl-kpis">
          <div className="panel" data-testid="pl-kpi-visits">
            <dt>{t('partnerLanding.stats.visits')}</dt>
            <dd>{st.totals.visits}</dd>
          </div>
          <div className="panel" data-testid="pl-kpi-applications">
            <dt>{t('partnerLanding.stats.applications')}</dt>
            <dd>{st.totals.applications}</dd>
          </div>
          <div className="panel" data-testid="pl-kpi-rate">
            <dt>{t('partnerLanding.stats.rate')}</dt>
            <dd>{percent(st.totals.rate, none)}</dd>
            <p className="muted pl-small">{t('partnerLanding.stats.rateHint')}</p>
          </div>
        </dl>
        <div className="pl-charts">
          <LineChart
            title={t('partnerLanding.stats.dailyChart')}
            data={st.byDay.map((d) => ({ label: d.date.slice(5), value: d.visits }))}
            height={200}
            tableFormat={fullNumber}
          />
          <BarChart
            title={t('partnerLanding.stats.langChart')}
            desc={t('partnerLanding.stats.langChartDesc')}
            data={st.byLang.map((l) => ({ label: t(`partnerLanding.langNames.${l.lang}`), value: l.visits }))}
            height={200}
            tableFormat={fullNumber}
          />
        </div>
        <DataTable caption={t('partnerLanding.stats.managerCaption')} columns={columns} rows={st.byManager} rowKey={(m) => m.code ?? 'direct'} />
      </>
    );
  };

  const empty = !data || data.totals.visits + data.totals.applications === 0;
  return (
    <div className="pl-stats" ref={rootRef} tabIndex={-1} data-testid="pl-stats">
      <div className="pl-actions">
        <button type="button" className="btn" aria-disabled={actions.busy || undefined} onClick={simulate}>
          {t('partnerLanding.stats.simulate')}
        </button>
        {/* 데이터가 없을 때만 막는다(처리 중 표시와 무관해 누르는 도중 사라지지 않는다). */}
        <button type="button" className="btn btn-ghost" disabled={empty} onClick={exportCsv}>
          {t('partnerLanding.stats.exportCsv')}
        </button>
      </div>
      {stats.status === 'error' && data !== undefined && <StaleBanner onRetry={stats.retry} />}
      {body()}
    </div>
  );
}
