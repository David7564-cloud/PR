import { Fragment, useId, useMemo, useState } from 'react';
import { LineChart } from '@shared/components/charts';
import { HBarChart } from '@shared/components/charts/HBarChart';
import { DataTable, sortRows, type Column, type SortState } from '@shared/components/DataTable';
import { EmptyState } from '@shared/components/StatusViews';
import { downloadCsv, toCsv } from '@shared/demo-kit/csv';
import { useI18n } from '@shared/i18n/I18nProvider';
import { contentDaily, partnerRanking, partnerTop, ranking, RANKING_CSV_COLUMNS, type PartnerRow, type RankRow } from '../analytics';
import { RA_ID, type Catalog } from '../domain';
import { useFormat } from './format';
import { useLabels } from './labels';
import { RankChange } from './RankChange';
import { BASES, type Analysis, type Basis } from './useFilters';

/** 막대 개수 선택지. 0 = 전체 */
const TOP_N = [10, 20, 50, 0] as const;
export const PAGE_SIZE = 10;

export interface PartnersTabProps {
  analysis: Analysis;
  catalog: Catalog;
  seed: number;
  basis: Basis;
  onBasis: (basis: Basis) => void;
}

/**
 * 파트너·콘텐츠: 기준(파트너/콘텐츠)별 상위 막대, 파트너 표와 고른 파트너의 상위 콘텐츠,
 * 콘텐츠 랭킹(순위 변동·10개씩 쪽 나눔·행 펼침 일별 차트·CSV).
 */
export function PartnersTab({ analysis: a, catalog, seed, basis, onBasis }: PartnersTabProps) {
  const { t } = useI18n();
  const fmt = useFormat();
  const labels = useLabels();
  const p = (key: string, vars?: Record<string, string | number>) => t(`revenueAnalytics.partners.${key}`, vars);
  const r = (key: string, vars?: Record<string, string | number>) => t(`revenueAnalytics.ranking.${key}`, vars);
  const { from, to } = a.range;
  const baseId = useId();
  const partners = useMemo(() => partnerRanking(a.selected, catalog, from, to), [a.selected, catalog, from, to]);
  const contents = useMemo(() => ranking(a.selected, catalog.contents, from, to), [a.selected, catalog, from, to]);
  const [topN, setTopN] = useState<number>(10);
  const [focus, setFocus] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState>({ key: 'amount', dir: 'desc' });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  const focusId = focus !== null && partners.some((x) => x.partnerId === focus) ? focus : (partners[0]?.partnerId ?? null);
  const focusRow = partners.find((x) => x.partnerId === focusId) ?? null;
  const focusTop = useMemo(() => (focusId ? partnerTop(a.selected, catalog, focusId, from, to) : []), [a.selected, catalog, focusId, from, to]);

  const bars = basis === 'partner' ? partners.map((x) => ({ key: x.partnerId, label: x.name, value: x.amount })) : contents.map((x) => ({ key: x.contentId, label: x.name, value: x.amount }));

  const partnerCols: Column<PartnerRow>[] = [
    { key: 'rank', header: r('rank'), sortValue: (x) => x.rank, align: 'right' },
    { key: 'name', header: r('partner'), sortValue: (x) => x.name },
    { key: 'country', header: p('country'), sortValue: (x) => x.country, render: (x) => labels.country(x.country) },
    { key: 'manager', header: p('manager'), sortValue: (x) => x.manager },
    { key: 'amount', header: r('amount'), sortValue: (x) => x.amount, render: (x) => fmt.amount(x.amount), align: 'right' },
    { key: 'buyers', header: p('buyers'), sortValue: (x) => x.buyers, render: (x) => fmt.amount(x.buyers), align: 'right' },
    { key: 'contents', header: p('contents'), sortValue: (x) => x.contents, align: 'right' },
    { key: 'share', header: r('share'), sortValue: (x) => x.share, render: (x) => fmt.share(x.share), align: 'right' },
    { key: 'change', header: r('change'), sortValue: (x) => x.change ?? -1e9, render: (x) => fmt.pct(x.change), align: 'right' },
  ];
  const contentCols: Column<RankRow>[] = [
    {
      key: 'rank',
      header: r('rank'),
      sortValue: (x) => x.rank,
      render: (x) => (
        <>
          {x.rank} <RankChange rank={x.rank} prevRank={x.prevRank} />
        </>
      ),
      align: 'right',
    },
    { key: 'name', header: r('name'), sortValue: (x) => x.name },
    { key: 'partner', header: r('partner'), sortValue: (x) => x.partner },
    { key: 'type', header: r('type'), sortValue: (x) => x.type, render: (x) => labels.genre(x.type) },
    { key: 'amount', header: r('amount'), sortValue: (x) => x.amount, render: (x) => fmt.amount(x.amount), align: 'right' },
    { key: 'units', header: r('units'), sortValue: (x) => x.units, render: (x) => fmt.amount(x.units), align: 'right' },
    { key: 'buyers', header: p('buyers'), sortValue: (x) => x.buyers, render: (x) => fmt.amount(x.buyers), align: 'right' },
    { key: 'share', header: r('share'), sortValue: (x) => x.share, render: (x) => fmt.share(x.share), align: 'right' },
    { key: 'change', header: r('change'), sortValue: (x) => x.change ?? -1e9, render: (x) => fmt.pct(x.change), align: 'right' },
  ];
  const sorted = sortRows(contents, contentCols, sort);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const pageRows = sorted.slice(cur * PAGE_SIZE, (cur + 1) * PAGE_SIZE);
  const toggleSort = (key: string) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));
    setPage(0);
  };
  const caption = r('caption', { from, to });

  return (
    <div className="ra-ranking">
      <div className="ra-row">
        <div role="group" aria-label={p('basis')} className="ra-units">
          {BASES.map((b) => (
            <button key={b} type="button" className="chip" aria-pressed={basis === b} onClick={() => onBasis(b)}>
              {p(`bases.${b}`)}
            </button>
          ))}
        </div>
        <label className="ra-inline">
          {p('topN')}
          <select value={topN} onChange={(e) => setTopN(Number(e.target.value))}>
            {TOP_N.map((n) => (
              <option key={n} value={n}>
                {n === 0 ? p('all') : n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <HBarChart
        title={p('chartTitle', { basis: p(`bases.${basis}`), from, to })}
        desc={p('chartDesc')}
        items={topN === 0 ? bars : bars.slice(0, topN)}
        format={fmt.compact}
        full={fmt.amount}
        valueHeader={r('amount')}
        onActive={(key) => {
          if (basis === 'partner' && key !== null) setFocus(key);
        }}
      />
      {basis === 'partner' && (
        <div className="ra-charts">
          <DataTable
            caption={p('caption', { from, to })}
            columns={partnerCols}
            rows={partners}
            rowKey={(x) => x.partnerId}
            initialSort={{ key: 'amount', dir: 'desc' }}
            empty={<EmptyState title={p('empty')} />}
          />
          {focusRow && (
            <section className="ra-rule panel" data-testid="ra-partner-top" aria-live="polite">
              <h3>{p('topOf', { name: focusRow.name })}</h3>
              <ol className="ra-toplist">
                {focusTop.map((x) => (
                  <li key={x.contentId}>
                    {x.name} <span className="muted">{`${fmt.amount(x.amount)} · ${fmt.share(x.share)}`}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
      <div className="ra-row">
        <p className="muted" data-testid="ra-ranking-count">
          {p('count', { count: contents.length, from, to })}
        </p>
        <button type="button" className="btn btn-ghost" disabled={contents.length === 0} onClick={() => downloadCsv(`${RA_ID}-ranking-seed-${seed}-${from}-${to}.csv`, toCsv(sorted, RANKING_CSV_COLUMNS))}>
          {r('export')}
        </button>
      </div>
      {contents.length === 0 ? (
        <EmptyState title={r('empty')} />
      ) : (
        <>
          <div className="table-wrap" role="region" aria-label={caption} tabIndex={0}>
            <table className="data-table">
              <caption>{caption}</caption>
              <thead>
                <tr>
                  {contentCols.map((c) => (
                    <th key={c.key} scope="col" className={c.align === 'right' ? 'num' : undefined} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                      <button type="button" className="th-sort" onClick={() => toggleSort(c.key)}>
                        {c.header}
                        <span aria-hidden="true">{sort.key === c.key ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
                      </button>
                    </th>
                  ))}
                  <th scope="col">
                    <span className="sr-only">{p('detail')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const isOpen = open === row.contentId;
                  const detailId = `${baseId}-${row.contentId}`;
                  return (
                    <Fragment key={row.contentId}>
                      <tr>
                        {contentCols.map((c) => (
                          <td key={c.key} className={c.align === 'right' ? 'num' : undefined}>
                            {c.render ? c.render(row) : String(c.sortValue?.(row) ?? '')}
                          </td>
                        ))}
                        <td>
                          <button type="button" className="ra-link" aria-expanded={isOpen} aria-controls={isOpen ? detailId : undefined} onClick={() => setOpen(isOpen ? null : row.contentId)}>
                            {p('expand')}
                            <span className="sr-only"> {row.name}</span>
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr id={detailId}>
                          <td colSpan={contentCols.length + 1}>
                            <LineChart title={p('dailyTitle', { name: row.name, from, to })} data={contentDaily(a.selected, row.contentId, from, to)} format={fmt.compact} tableFormat={fmt.amount} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* 끝 쪽에서 disabled 로 바꾸면 누른 버튼의 포커스가 문서 본문으로 빠지므로 aria-disabled + 누름 무시 */}
          <div className="ra-pager">
            <button type="button" className="btn btn-ghost" aria-disabled={cur === 0 || undefined} onClick={() => cur > 0 && setPage(cur - 1)}>
              {p('prev')}
            </button>
            <span aria-live="polite">{p('page', { page: cur + 1, total: pages })}</span>
            <button type="button" className="btn btn-ghost" aria-disabled={cur >= pages - 1 || undefined} onClick={() => cur < pages - 1 && setPage(cur + 1)}>
              {p('next')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
