import { useMemo } from 'react';
import { DataTable, type Column } from '@shared/components/DataTable';
import { downloadCsv, toCsv } from '@shared/demo-kit/csv';
import { useI18n } from '@shared/i18n/I18nProvider';
import { DAILY_CSV_COLUMNS, dailyTable, type DailyRow } from '../analytics';
import { RA_ID } from '../domain';
import { useFormat } from './format';
import type { Analysis } from './useFilters';

/** 데일리: 기간의 날마다 한 줄(최근 날짜가 위), 열 정렬, CSV. */
export function DailyTab({ analysis: a, seed }: { analysis: Analysis; seed: number }) {
  const { t } = useI18n();
  const fmt = useFormat();
  const k = (key: string, vars?: Record<string, string | number>) => t(`revenueAnalytics.dailyTab.${key}`, vars);
  const { from, to } = a.range;
  const rows = useMemo(() => dailyTable(a.rows, from, to), [a.rows, from, to]);
  const num = (key: keyof DailyRow, header: string): Column<DailyRow> => ({ key, header, sortValue: (r) => r[key] as number, render: (r) => fmt.amount(r[key] as number), align: 'right' });
  const columns: Column<DailyRow>[] = [
    { key: 'date', header: k('date'), sortValue: (r) => r.date },
    num('amount', k('amount')),
    num('cancel', k('cancel')),
    num('net', k('net')),
    num('units', k('units')),
    num('buyers', k('buyers')),
    num('contents', k('contents')),
  ];
  return (
    <div className="ra-ranking">
      <div className="ra-row">
        <p className="muted ra-method">{k('note')}</p>
        <button type="button" className="btn btn-ghost" onClick={() => downloadCsv(`${RA_ID}-daily-seed-${seed}-${from}-${to}.csv`, toCsv([...rows].reverse(), DAILY_CSV_COLUMNS))}>
          {k('export')}
        </button>
      </div>
      <DataTable caption={k('caption', { from, to })} columns={columns} rows={rows} rowKey={(r) => r.date} initialSort={{ key: 'date', dir: 'desc' }} />
    </div>
  );
}
