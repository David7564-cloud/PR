import { useId, useState } from 'react';
import { DataTable, type Column } from '@shared/components/DataTable';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { countByStatus, filterLeads, STATUSES, type Lead, type LeadFilter } from '../domain';
import { classifyMatch } from '../matching';

export interface LeadTableProps {
  leads: Lead[];
  /** 후보가 0건일 때의 문구(수집 전 / 빈 시나리오를 화면이 구분해 넘긴다). */
  empty: { title: string; body: string };
  onOpen: (lead: Lead) => void;
  /** 지금 보이는(필터·검색 적용된) 행만 넘긴다. 화면은 키트 toCsv·downloadCsv 로 내려받는다. */
  onExport: (rows: Lead[]) => void;
}

const CHIPS: readonly LeadFilter['status'][] = ['all', ...STATUSES];

/**
 * 후보 목록: 단계 칩(토글 버튼, 글자는 고정·눌림은 aria-pressed)·검색·CSV·표.
 * DataTable 은 행에 속성을 붙일 수 없어 상태 배지에 `data-lead-id`·`data-status` 를 붙인다(계획 gap 1).
 */
export function LeadTable({ leads, empty, onOpen, onExport }: LeadTableProps) {
  const { t } = useI18n();
  const uid = useId();
  const [filter, setFilter] = useState<LeadFilter>({ status: 'all', query: '' });
  const heading = <h2 id={`${uid}-h`}>{t('partnerOutreach.table.caption')}</h2>;
  if (leads.length === 0) {
    return (
      <section className="po-leads panel" aria-labelledby={`${uid}-h`}>
        {heading}
        <EmptyState title={empty.title} body={empty.body} />
      </section>
    );
  }
  const counts = countByStatus(leads);
  const rows = filterLeads(leads, filter);
  const matchText = (l: Lead) => {
    if (!l.match) return '-';
    const vars = { partner: l.match.partnerName, score: Math.round(l.match.score * 100) };
    return classifyMatch(l.match) === 'review' ? t('partnerOutreach.table.matchReview', vars) : t('partnerOutreach.table.matchValue', vars);
  };
  const columns: Column<Lead>[] = [
    { key: 'name', header: t('partnerOutreach.table.name'), sortValue: (l) => l.name },
    { key: 'source', header: t('partnerOutreach.table.source'), sortValue: (l) => l.source, render: (l) => t(`partnerOutreach.sources.${l.source}`) },
    { key: 'language', header: t('partnerOutreach.table.language'), render: (l) => (l.contact ? t(`partnerOutreach.langs.${l.contact.language}`) : '-') },
    {
      key: 'status',
      header: t('partnerOutreach.table.status'),
      sortValue: (l) => STATUSES.indexOf(l.status),
      render: (l) => (
        <span className="badge po-status" data-status={l.status} data-lead-id={l.id}>
          {t(`partnerOutreach.statuses.${l.status}`)}
        </span>
      ),
    },
    { key: 'email', header: t('partnerOutreach.table.email'), render: (l) => l.contact?.email ?? t('partnerOutreach.table.noEmail') },
    { key: 'match', header: t('partnerOutreach.table.match'), align: 'right', sortValue: (l) => l.match?.score ?? 0, render: matchText },
    {
      key: 'action',
      header: t('partnerOutreach.table.action'),
      render: (l) => (
        <button type="button" className="po-link" aria-label={t('partnerOutreach.table.openLabel', { name: l.name })} onClick={() => onOpen(l)}>
          {t('partnerOutreach.table.open')}
        </button>
      ),
    },
  ];
  return (
    <section className="po-leads panel" aria-labelledby={`${uid}-h`}>
      {heading}
      <div className="po-filter" role="group" aria-label={t('partnerOutreach.table.filterLabel')}>
        {CHIPS.map((c) => (
          <button key={c} type="button" className="chip" aria-pressed={filter.status === c} onClick={() => setFilter({ ...filter, status: c })}>
            {c === 'all'
              ? t('partnerOutreach.table.all', { count: leads.length })
              : t('partnerOutreach.table.chip', { label: t(`partnerOutreach.statuses.${c}`), count: counts[c] })}
          </button>
        ))}
      </div>
      <div className="po-table-tools">
        <input
          type="search"
          aria-label={t('partnerOutreach.table.search')}
          placeholder={t('partnerOutreach.table.searchPlaceholder')}
          value={filter.query}
          onChange={(e) => setFilter({ ...filter, query: e.target.value })}
        />
        <button type="button" className="btn btn-ghost" disabled={rows.length === 0} onClick={() => onExport(rows)}>
          {t('partnerOutreach.table.exportCsv')}
        </button>
      </div>
      <DataTable
        caption={t('partnerOutreach.table.caption')}
        columns={columns}
        rows={rows}
        rowKey={(l) => l.id}
        empty={<p className="muted">{t('partnerOutreach.table.noResults')}</p>}
      />
    </section>
  );
}
