import { useMemo, useState } from 'react';
import { DataTable, type Column } from '@shared/components/DataTable';
import { EmptyState } from '@shared/components/StatusViews';
import { downloadCsv, toCsv } from '@shared/demo-kit/csv';
import { useI18n } from '@shared/i18n/I18nProvider';
import { matchesSearch, ranking, RANKING_CSV_COLUMNS, type RankRow } from '../analytics';
import { periodRange, RA_ID, type Catalog, type FactRow, type Period } from '../domain';
import { useFormat } from './format';

export interface RankingProps { rows: FactRow[]; catalog: Catalog; asOf: string; period: Period; seed: number }

/** 콘텐츠 랭킹: 검색(이름·파트너·id), 열 정렬, 필터(기간·채널·유형은 상단 필터), CSV 내보내기. */
export function Ranking({ rows, catalog, asOf, period, seed }: RankingProps) {
  const { t } = useI18n();
  const fmt = useFormat();
  const [q, setQ] = useState('');
  const { from, to } = periodRange(asOf, period);
  const all = useMemo(() => ranking(rows, catalog.contents, from, to), [rows, catalog, from, to]);
  const shown = useMemo(() => all.filter((r) => matchesSearch(r, q)), [all, q]);
  const columns: Column<RankRow>[] = [
    { key: 'rank', header: t('revenueAnalytics.ranking.rank'), sortValue: (r) => r.rank, align: 'right' },
    { key: 'name', header: t('revenueAnalytics.ranking.name'), sortValue: (r) => r.name },
    { key: 'partner', header: t('revenueAnalytics.ranking.partner'), sortValue: (r) => r.partner },
    { key: 'type', header: t('revenueAnalytics.ranking.type'), sortValue: (r) => r.type, render: (r) => t(`revenueAnalytics.contentTypes.${r.type}`) },
    { key: 'amount', header: t('revenueAnalytics.ranking.amount'), sortValue: (r) => r.amount, render: (r) => fmt.amount(r.amount), align: 'right' },
    { key: 'units', header: t('revenueAnalytics.ranking.units'), sortValue: (r) => r.units, render: (r) => fmt.amount(r.units), align: 'right' },
    { key: 'share', header: t('revenueAnalytics.ranking.share'), sortValue: (r) => r.share, render: (r) => fmt.share(r.share), align: 'right' },
    { key: 'change', header: t('revenueAnalytics.ranking.change'), sortValue: (r) => r.change ?? -1e9, render: (r) => fmt.pct(r.change), align: 'right' },
  ];
  return (
    <div className="ra-ranking">
      <div className="ra-row">
        <label className="ra-search">
          {t('revenueAnalytics.ranking.search')}
          <input type="search" value={q} placeholder={t('revenueAnalytics.ranking.searchPlaceholder')} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={shown.length === 0}
          onClick={() => downloadCsv(`${RA_ID}-ranking-seed-${seed}-${from}-${to}.csv`, toCsv(shown, RANKING_CSV_COLUMNS))}
        >
          {t('revenueAnalytics.ranking.export')}
        </button>
      </div>
      <p className="muted" data-testid="ra-ranking-count">
        {t('revenueAnalytics.ranking.count', { count: shown.length, from, to })}
      </p>
      <DataTable
        caption={t('revenueAnalytics.ranking.caption', { from, to })}
        columns={columns}
        rows={shown}
        rowKey={(r) => r.contentId}
        initialSort={{ key: 'amount', dir: 'desc' }}
        empty={<EmptyState title={t('revenueAnalytics.ranking.empty')} />}
      />
    </div>
  );
}
