import { useMemo } from 'react';
import { BarChart } from '@shared/components/charts';
import { AreaShareChart } from '@shared/components/charts/AreaShareChart';
import { DonutChart } from '@shared/components/charts/DonutChart';
import { Heatmap } from '@shared/components/charts/Heatmap';
import { useI18n } from '@shared/i18n/I18nProvider';
import { REGIONS } from '@synthetic/names';
import { aggregate, aggregateBy, sumBy } from '../aggregate';
import type { Catalog, Dimension } from '../domain';
import { countryGenre, topWithOther, weekdayPattern } from '../patterns';
import { useFormat } from './format';
import { useDimensionLabel, useLabels } from './labels';
import type { Analysis } from './useFilters';

/** 도넛 조각 수(나머지는 "그 외") */
const DONUT_TOP = 5;

/** 국가·장르: 채널 비중 추이, 담당자·국가·장르 도넛, 국가 × 장르 열지도, 요일별 일평균. */
export function GeoTab({ analysis: a, catalog }: { analysis: Analysis; catalog: Catalog }) {
  const { t } = useI18n();
  const fmt = useFormat();
  const labels = useLabels();
  const dimLabel = useDimensionLabel(catalog);
  const g = (key: string, vars?: Record<string, string | number>) => t(`revenueAnalytics.geo.${key}`, vars);
  const { from, to } = a.range;
  const channelIds = catalog.channels.map((c) => c.id);
  const countries = REGIONS.filter((r) => catalog.partners.some((p) => p.country === r));
  const genres = [...new Set(catalog.contents.map((c) => c.type))];

  const buckets = useMemo(() => aggregate(a.rows, from, to, a.unit), [a.rows, from, to, a.unit]);
  const share = useMemo(() => aggregateBy(a.rows, from, to, a.unit, 'channels', channelIds, a.idx), [a.rows, from, to, a.unit, channelIds.join(), a.idx]);
  const channelSums = sumBy(a.rows, (r) => r.channelId);
  const channelTotal = [...channelSums.values()].reduce((s, v) => s + v, 0);
  const shareLine = channelIds
    .filter((id) => (channelSums.get(id) ?? 0) > 0)
    .map((id) => `${labels.channel(id)} ${fmt.share((channelSums.get(id) ?? 0) / channelTotal)}`)
    .join(' · ');

  const donut = (dim: Dimension, keyOf: (contentId: string) => string) =>
    topWithOther(sumBy(a.rows, (r) => keyOf(r.contentId)), DONUT_TOP).map((x) => ({ key: x.key, label: dimLabel(dim, x.key), value: x.value }));
  const heat = useMemo(() => countryGenre(a.rows, a.idx, countries, genres), [a.rows, a.idx, countries.join(), genres.join()]);
  const weekdays = useMemo(() => weekdayPattern(a.rows, from, to), [a.rows, from, to]);

  return (
    <div className="ra-overview">
      <section>
        <AreaShareChart
          title={g('shareTitle', { unit: t(`revenueAnalytics.filterBar.units.${a.unit}`) })}
          desc={g('shareDesc')}
          categories={buckets.map((b) => b.label)}
          series={share.map((s) => ({ key: s.key, label: labels.channel(s.key), values: s.values }))}
          full={fmt.amount}
        />
        {channelTotal > 0 && (
          <p className="ra-note" data-testid="ra-geo-share">
            {g('shareLine', { list: shareLine })}
          </p>
        )}
      </section>
      <div className="ra-donuts">
        <DonutChart title={g('managersTitle')} desc={g('donutDesc')} data={donut('managers', (id) => a.idx.manager.get(id) ?? '')} full={fmt.amount} />
        <DonutChart title={g('countriesTitle')} desc={g('donutDesc')} data={donut('countries', (id) => a.idx.country.get(id) ?? '')} full={fmt.amount} />
        <DonutChart title={g('genresTitle')} desc={g('donutDesc')} data={donut('genres', (id) => a.idx.genre.get(id) ?? '')} full={fmt.amount} />
      </div>
      <div className="ra-charts">
        <Heatmap
          title={g('heatTitle')}
          desc={g('heatDesc')}
          rows={heat.rows.map((k) => ({ key: k, label: labels.country(k) }))}
          cols={heat.cols.map((k) => ({ key: k, label: labels.genre(k) }))}
          values={heat.values}
          format={fmt.compact}
          full={fmt.amount}
          corner={g('corner')}
        />
        <BarChart
          title={g('weekdayTitle')}
          data={weekdays.map((w) => ({ label: g(`weekdays.${w.weekday}`), value: w.avg }))}
          format={fmt.compact}
          tableFormat={fmt.amount}
        />
      </div>
    </div>
  );
}
