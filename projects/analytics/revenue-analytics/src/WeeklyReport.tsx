import { useId, useMemo } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { Catalog, FactRow, IngestLog } from '../domain';
import { TIERS } from '../insights';
import { REPORT_NEW_WINDOW, weeklyReport } from '../report';
import { useFormat } from './format';
import { useLabels } from './labels';
import { TierBadge } from './NewContent';

export interface WeeklyReportProps { rows: FactRow[]; catalog: Catalog; asOf: string; latestIngest: IngestLog | null; seed: number }

/** 인쇄용 주간 리포트. 필터와 무관하게 기준일까지 7일 전체를 요약한다. 인쇄 CSS 는 revenue-analytics.css 의 @media print. */
export function WeeklyReportView({ rows, catalog, asOf, latestIngest, seed }: WeeklyReportProps) {
  const { t } = useI18n();
  const fmt = useFormat();
  const uid = useId();
  const r = useMemo(() => weeklyReport(rows, catalog, asOf), [rows, catalog, asOf]);
  const channelName = useLabels().channel;
  return (
    <article className="ra-report" aria-labelledby={`${uid}-h`} data-testid="ra-weekly-report">
      <div className="ra-report-head">
        <h2 id={`${uid}-h`}>{t('revenueAnalytics.report.title', { from: r.from, to: r.to })}</h2>
        <button type="button" className="btn ra-no-print" onClick={() => window.print()}>
          {t('revenueAnalytics.report.print')}
        </button>
      </div>
      <p className="muted">{t('revenueAnalytics.report.disclaimer', { seed })}</p>

      <section aria-labelledby={`${uid}-sum`}>
        <h3 id={`${uid}-sum`}>{t('revenueAnalytics.report.summaryTitle')}</h3>
        <dl className="ra-dl">
          <dt>{t('revenueAnalytics.report.total')}</dt>
          <dd data-testid="ra-report-total">{fmt.amount(r.total)}</dd>
          <dt>{t('revenueAnalytics.report.prevTotal')}</dt>
          <dd>{fmt.amount(r.prevTotal)}</dd>
          <dt>{t('revenueAnalytics.report.change')}</dt>
          <dd>{fmt.pct(r.change)}</dd>
        </dl>
      </section>

      <section aria-labelledby={`${uid}-kpi`} data-testid="ra-report-kpis">
        <h3 id={`${uid}-kpi`}>{t('revenueAnalytics.report.kpiTitle')}</h3>
        <dl className="ra-dl">
          <dt>{t('revenueAnalytics.kpi6.avg')}</dt>
          <dd>{fmt.amount(r.kpis.dailyAvg)}</dd>
          <dt>{t('revenueAnalytics.kpi6.peak')}</dt>
          <dd>{r.kpis.peak ? `${r.kpis.peak.date} · ${fmt.amount(r.kpis.peak.amount)}` : t('revenueAnalytics.kpi6.peakNone')}</dd>
          <dt>{t('revenueAnalytics.kpi6.buyers')}</dt>
          <dd>{fmt.amount(r.kpis.buyers)}</dd>
          <dt>{t('revenueAnalytics.kpi6.arppu')}</dt>
          <dd>{r.kpis.arppu === null ? '-' : fmt.amount(r.kpis.arppu)}</dd>
        </dl>
      </section>

      <section aria-labelledby={`${uid}-days`}>
        <h3 id={`${uid}-days`}>{t('revenueAnalytics.report.dailyTitle')}</h3>
        <table className="ra-table">
          <caption className="sr-only">{t('revenueAnalytics.report.dailyTitle')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('revenueAnalytics.report.date')}</th>
              <th scope="col" className="num">{t('revenueAnalytics.report.amount')}</th>
            </tr>
          </thead>
          <tbody>
            {r.days.map((d) => (
              <tr key={d.label}>
                <th scope="row">{d.label}</th>
                <td className="num">{fmt.amount(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby={`${uid}-top`}>
        <h3 id={`${uid}-top`}>{t('revenueAnalytics.report.topTitle')}</h3>
        <table className="ra-table">
          <caption className="sr-only">{t('revenueAnalytics.report.topTitle')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('revenueAnalytics.ranking.rank')}</th>
              <th scope="col">{t('revenueAnalytics.ranking.name')}</th>
              <th scope="col" className="num">{t('revenueAnalytics.ranking.amount')}</th>
              <th scope="col" className="num">{t('revenueAnalytics.ranking.share')}</th>
            </tr>
          </thead>
          <tbody>
            {r.top.map((x) => (
              <tr key={x.contentId}>
                <td>{x.rank}</td>
                <th scope="row">{x.name}</th>
                <td className="num">{fmt.amount(x.amount)}</td>
                <td className="num">{fmt.share(x.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby={`${uid}-ch`}>
        <h3 id={`${uid}-ch`}>{t('revenueAnalytics.report.channelsTitle')}</h3>
        <table className="ra-table">
          <caption className="sr-only">{t('revenueAnalytics.report.channelsTitle')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('revenueAnalytics.campaigns.channel')}</th>
              <th scope="col" className="num">{t('revenueAnalytics.report.amount')}</th>
              <th scope="col" className="num">{t('revenueAnalytics.ranking.share')}</th>
            </tr>
          </thead>
          <tbody>
            {r.channels.map((c) => (
              <tr key={c.id}>
                <th scope="row">{channelName(c.id)}</th>
                <td className="num">{fmt.amount(c.amount)}</td>
                <td className="num">{fmt.share(c.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby={`${uid}-new`}>
        <h3 id={`${uid}-new`}>{t('revenueAnalytics.report.tiersTitle', { days: REPORT_NEW_WINDOW })}</h3>
        <ul className="ra-tier-counts">
          {TIERS.map((tier) => (
            <li key={tier}>
              <TierBadge tier={tier} /> {t('revenueAnalytics.report.count', { count: r.tiers[tier] })}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby={`${uid}-cmp`}>
        <h3 id={`${uid}-cmp`}>{t('revenueAnalytics.report.campaignsTitle')}</h3>
        {r.campaigns.length === 0 ? (
          <p className="muted">{t('revenueAnalytics.report.campaignsEmpty')}</p>
        ) : (
          <ul>
            {r.campaigns.map((c) => (
              <li key={c.campaignId}>
                {`${c.name} · ${channelName(c.channelId)} · ${c.start} ~ ${c.end}`} · {t('revenueAnalytics.campaigns.uplift')} {fmt.pct(c.uplift)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${uid}-q`}>
        <h3 id={`${uid}-q`}>{t('revenueAnalytics.report.qualityTitle')}</h3>
        <p data-testid="ra-report-quality">
          {latestIngest
            ? t('revenueAnalytics.report.qualityLine', {
                source: t(`revenueAnalytics.pipeline.sources.${latestIngest.source}`),
                at: latestIngest.at.slice(0, 16).replace('T', ' '),
                added: latestIngest.added,
                malformed: latestIngest.counts.malformed,
                duplicate: latestIngest.counts.duplicate,
                existing: latestIngest.counts.existing,
                missing: latestIngest.counts['missing-day'],
              })
            : t('revenueAnalytics.report.qualityNone')}
        </p>
      </section>
    </article>
  );
}
