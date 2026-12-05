import { useMemo } from 'react';
import { LineChart } from '@shared/components/charts';
import { StackedBarChart } from '@shared/components/StackedBarChart';
import { useI18n } from '@shared/i18n/I18nProvider';
import { channelShare, computeKpi, dailyTotals, type Change } from '../analytics';
import { periodRange, qualityIssues, type Catalog, type FactRow, type IngestLog, type Period } from '../domain';
import { useFormat } from './format';

export interface OverviewProps {
  /** 채널·유형 필터를 적용한 행 */
  rows: FactRow[];
  catalog: Catalog;
  asOf: string;
  period: Period;
  latestIngest: IngestLog | null;
  pendingDays: number;
}

function ChangeLine({ c, label }: { c: Change; label: string }) {
  const fmt = useFormat();
  const cls = c.change === null ? 'muted' : c.change >= 0 ? 'ra-up' : 'ra-down';
  return (
    <small>
      <span className={cls}>{fmt.pct(c.change)}</span> <span className="muted">{label}</span>
    </small>
  );
}

/** KPI(기간 합계·전일 대비·전월 대비), 일별 추이, 유통 채널별 점유율. */
export function Overview({ rows, catalog, asOf, period, latestIngest, pendingDays }: OverviewProps) {
  const { t } = useI18n();
  const fmt = useFormat();
  const { from, to } = periodRange(asOf, period);
  const kpi = useMemo(() => computeKpi(rows, asOf, period), [rows, asOf, period]);
  const trend = useMemo(() => dailyTotals(rows, from, to), [rows, from, to]);
  const share = useMemo(() => channelShare(rows, catalog.channels, from, to), [rows, catalog, from, to]);
  const issues = latestIngest ? qualityIssues(latestIngest.counts) : 0;
  return (
    <div className="ra-overview">
      <p className="ra-asof">
        <b data-testid="ra-asof">{t('revenueAnalytics.asOf', { date: asOf })}</b> <span className="muted">· {t('revenueAnalytics.unitNote')}</span>
      </p>
      {pendingDays > 0 && (
        <p className="ra-note" data-testid="ra-pending">
          {t('revenueAnalytics.pending', { days: pendingDays })}
        </p>
      )}
      {issues > 0 && (
        <p className="ra-warn" role="note" data-testid="ra-quality">
          {t('revenueAnalytics.qualityWarn', { count: issues })}
        </p>
      )}
      <ul className="ra-kpis">
        <li className="ra-kpi panel" data-testid="ra-kpi-total">
          <span>{t('revenueAnalytics.kpi.total', { days: period })}</span>
          <b>{fmt.amount(kpi.total)}</b>
          <small className="muted">{t('revenueAnalytics.unit')}</small>
        </li>
        <li className="ra-kpi panel" data-testid="ra-kpi-day">
          <span>{t('revenueAnalytics.kpi.day')}</span>
          <b>{fmt.amount(kpi.day.value)}</b>
          <ChangeLine c={kpi.day} label={t('revenueAnalytics.kpi.prev', { value: fmt.amount(kpi.day.prev) })} />
        </li>
        <li className="ra-kpi panel" data-testid="ra-kpi-month">
          <span>{t('revenueAnalytics.kpi.month', { days: kpi.month.days })}</span>
          <b>{fmt.amount(kpi.month.value)}</b>
          <ChangeLine c={kpi.month} label={t('revenueAnalytics.kpi.prev', { value: fmt.amount(kpi.month.prev) })} />
        </li>
      </ul>
      <p className="muted ra-method">{t('revenueAnalytics.kpi.method')}</p>
      <div className="ra-charts">
        <LineChart title={t('revenueAnalytics.trendTitle', { from, to })} data={trend} format={fmt.compact} tableFormat={fmt.amount} />
        <StackedBarChart
          title={t('revenueAnalytics.shareTitle')}
          desc={t('revenueAnalytics.shareDesc', { count: share.categories.length })}
          categories={share.categories}
          series={share.series}
          mode="share"
        />
      </div>
    </div>
  );
}
