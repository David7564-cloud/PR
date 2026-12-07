import { useMemo } from 'react';
import { ComboChart } from '@shared/components/charts/ComboChart';
import { MultiLineChart } from '@shared/components/charts/MultiLineChart';
import { useI18n } from '@shared/i18n/I18nProvider';
import { aggregate, aggregateBy, bucketKey, previousAmounts, splitDimension, sumBy, topContents } from '../aggregate';
import { dailyTable, ranking } from '../analytics';
import { recentMonths, yearOverlay } from '../compare';
import { concentration } from '../concentration';
import { pctChange, type Catalog } from '../domain';
import { ANOMALY_Z, MIN_ANOMALY_DAYS, overviewInsights, RANK_SHIFT_MIN, type InsightCard } from '../insights';
import { useFormat } from './format';
import { useDimensionLabel } from './labels';
import type { Analysis } from './useFilters';

/** 개요: 추이(막대+선 또는 차원별 여러 선), 최근 3개월, 연도 비교, 규칙 기반 인사이트, 집중도. */
export function OverviewTab({ analysis: a, catalog }: { analysis: Analysis; catalog: Catalog }) {
  const { t } = useI18n();
  const fmt = useFormat();
  const dimLabel = useDimensionLabel(catalog);
  const o = (key: string, vars?: Record<string, string | number>) => t(`revenueAnalytics.overview.${key}`, vars);
  const { from, to } = a.range;
  const unitName = t(`revenueAnalytics.filterBar.units.${a.unit}`);
  const name = (id: string) => dimLabel('contents', id);

  const buckets = useMemo(() => aggregate(a.rows, from, to, a.unit), [a.rows, from, to, a.unit]);
  const prevs = useMemo(() => previousAmounts(a.selected, buckets, a.unit), [a.selected, buckets, a.unit]);
  const split = splitDimension(a.selection);
  const splitSeries = useMemo(
    () => (split ? aggregateBy(a.rows, from, to, a.unit, split, a.selection[split], a.idx) : []),
    [a.rows, from, to, a.unit, split, a.selection, a.idx],
  );
  const months = useMemo(() => recentMonths(a.selected, to), [a.selected, to]);
  const years = useMemo(() => yearOverlay(a.selected, catalog.dataStart, to), [a.selected, catalog.dataStart, to]);
  const cards = useMemo(() => overviewInsights(ranking(a.selected, catalog.contents, from, to), dailyTable(a.rows, from, to)), [a.selected, a.rows, catalog, from, to]);
  const conc = useMemo(
    () => ({
      partners: concentration([...sumBy(a.rows, (r) => a.idx.partner.get(r.contentId) ?? '').values()]),
      contents: concentration([...sumBy(a.rows, (r) => r.contentId).values()]),
    }),
    [a.rows, a.idx],
  );

  const tipTop = (i: number) => {
    const b = buckets[i];
    const top = topContents(a.rows.filter((r) => bucketKey(r.date, a.unit) === b.key));
    return (
      <div data-testid="ra-tip-top" className="ra-tip-top">
        <div>
          {o('vsPrev')} {fmt.pct(pctChange(b.amount, prevs[i]))}
        </div>
        {top.length > 0 && (
          <>
            <div>{o('topTitle')}</div>
            <ol>
              {top.map((x) => (
                <li key={x.contentId}>
                  {name(x.contentId)} {fmt.amount(x.amount)}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    );
  };

  const cardText = (c: InsightCard) => {
    switch (c.kind) {
      case 'leader':
        return o('insights.leader', { name: c.name, share: fmt.share(c.share) });
      case 'anomaly':
        return o(`insights.${c.direction}`, { date: c.date, amount: fmt.amount(c.amount), z: c.z.toFixed(1) });
      case 'rank-shift':
        return o(c.delta > 0 ? 'insights.rankUp' : 'insights.rankDown', { name: c.name, prev: c.prevRank, rank: c.rank });
    }
  };

  const dayCats = Array.from({ length: 31 }, (_, i) => o('day', { d: i + 1 }));
  const monthCats = Array.from({ length: 12 }, (_, i) => o('month', { m: i + 1 }));
  const concRows = (['partners', 'contents'] as const).map((k) => ({ k, c: conc[k] }));

  return (
    <div className="ra-overview">
      <section className="ra-trend" data-testid="ra-trend">
        {split ? (
          <MultiLineChart
            title={o('splitTitle', { dim: t(`revenueAnalytics.filterBar.dims.${split}`), from, to, unit: unitName })}
            desc={o('splitDesc', { dim: t(`revenueAnalytics.filterBar.dims.${split}`) })}
            categories={buckets.map((b) => b.label)}
            series={splitSeries.map((s) => ({ key: s.key, label: dimLabel(split, s.key), values: s.values }))}
            format={fmt.compact}
            full={fmt.amount}
          />
        ) : (
          <ComboChart
            title={o('trendTitle', { from, to, unit: unitName })}
            desc={o('trendDesc')}
            data={buckets.map((b) => ({ label: b.label, bar: b.amount, line: b.buyers }))}
            barLabel={o('amount')}
            lineLabel={o('buyers')}
            formatBar={fmt.compact}
            formatLine={fmt.compact}
            fullBar={fmt.amount}
            fullLine={fmt.amount}
            extraTip={tipTop}
          />
        )}
      </section>
      <div className="ra-charts" data-testid="ra-months">
        <MultiLineChart
          title={o('monthsTitle')}
          desc={o('monthsDesc', { month: months[0].key })}
          categories={dayCats}
          series={months.map((m) => ({ key: m.key, label: m.key, values: m.daily }))}
          format={fmt.compact}
          full={fmt.amount}
        />
        <MultiLineChart
          title={o('monthsCumTitle')}
          desc={o('monthsDesc', { month: months[0].key })}
          categories={dayCats}
          series={months.map((m) => ({ key: m.key, label: m.key, values: m.cumulative }))}
          format={fmt.compact}
          full={fmt.amount}
        />
      </div>
      <section>
        <MultiLineChart
          title={o('yearTitle')}
          desc={o('yearDesc')}
          categories={monthCats}
          series={years.lines.map((l) => ({ key: l.key, label: l.key, values: l.values }))}
          format={fmt.compact}
          full={fmt.amount}
        />
        <p className="ra-note" data-testid="ra-yoy">
          {years.growth === null ? o('yoyNone') : o('yoy', { value: fmt.pct(years.growth), from: years.current.from, to: years.current.to })}
        </p>
      </section>
      <section className="ra-rule panel">
        <h3>{o('insightsTitle')}</h3>
        {cards.length === 0 ? (
          <p className="muted">{o('insights.none')}</p>
        ) : (
          <ul className="ra-insights">
            {cards.map((c, i) => (
              <li key={`${c.kind}-${i}`} className="ra-insight panel" data-testid={`ra-insight-${c.kind}`}>
                {cardText(c)}
              </li>
            ))}
          </ul>
        )}
        <p className="muted ra-method">{o('insights.rule', { z: ANOMALY_Z, days: MIN_ANOMALY_DAYS, shift: RANK_SHIFT_MIN })}</p>
      </section>
      <section className="ra-rule panel" data-testid="ra-concentration">
        <h3>{o('concentration.title')}</h3>
        <div className="ra-conc">
          {concRows.map(({ k, c }) => (
            <div key={k}>
              <h4>{o(`concentration.${k}`)}</h4>
              <dl className="ra-dl">
                <div className="ra-dl-row">
                  <dt>{o('concentration.count')}</dt>
                  <dd>{c.count}</dd>
                </div>
                <div className="ra-dl-row">
                  <dt>{o('concentration.hhi')}</dt>
                  <dd>{Math.round(c.hhi).toLocaleString()}</dd>
                </div>
                <div className="ra-dl-row">
                  <dt>{o('concentration.pareto')}</dt>
                  <dd>{o('concentration.paretoValue', { count: c.pareto, ratio: fmt.share(c.paretoRatio) })}</dd>
                </div>
                {c.top.map((x) => (
                  <div key={x.n} className="ra-dl-row">
                    <dt>{o('concentration.top', { n: x.n })}</dt>
                    <dd>{fmt.share(x.share)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <p className="muted ra-method">{o('concentration.note')}</p>
      </section>
    </div>
  );
}
