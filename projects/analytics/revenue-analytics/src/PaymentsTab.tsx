import { useMemo } from 'react';
import { HBarChart } from '@shared/components/charts/HBarChart';
import { DataTable, type Column } from '@shared/components/DataTable';
import { useI18n } from '@shared/i18n/I18nProvider';
import { paymentSummary, recentPaymentDays, type PaymentRow } from '../analytics';
import type { Catalog } from '../domain';
import { useFormat } from './format';
import { useLabels } from './labels';
import type { Analysis } from './useFilters';

/** 결제수단: 금액 막대, 요약 표(비중·취소·건당 금액), 기간 끝 날짜까지 최근 3일 표. */
export function PaymentsTab({ analysis: a, catalog }: { analysis: Analysis; catalog: Catalog }) {
  const { t } = useI18n();
  const fmt = useFormat();
  const labels = useLabels();
  const k = (key: string, vars?: Record<string, string | number>) => t(`revenueAnalytics.paymentTab.${key}`, vars);
  const { from, to } = a.range;
  const summary = useMemo(() => paymentSummary(a.rows, catalog.payments, from, to), [a.rows, catalog, from, to]);
  const recent = useMemo(() => recentPaymentDays(a.selected, catalog.payments, to), [a.selected, catalog, to]);
  const columns: Column<PaymentRow>[] = [
    { key: 'method', header: k('method'), sortValue: (r) => labels.payment(r.paymentId) },
    { key: 'amount', header: k('amount'), sortValue: (r) => r.amount, render: (r) => fmt.amount(r.amount), align: 'right' },
    { key: 'share', header: k('share'), sortValue: (r) => r.share, render: (r) => fmt.share(r.share), align: 'right' },
    { key: 'cancel', header: k('cancel'), sortValue: (r) => r.cancel, render: (r) => fmt.amount(r.cancel), align: 'right' },
    { key: 'units', header: k('units'), sortValue: (r) => r.units, render: (r) => fmt.amount(r.units), align: 'right' },
    { key: 'buyers', header: k('buyers'), sortValue: (r) => r.buyers, render: (r) => fmt.amount(r.buyers), align: 'right' },
    { key: 'avg', header: k('avgTicket'), sortValue: (r) => r.avgTicket ?? -1, render: (r) => (r.avgTicket === null ? '-' : fmt.amount(r.avgTicket)), align: 'right' },
  ];
  return (
    <div className="ra-overview">
      <div className="ra-charts">
        <HBarChart
          title={k('chartTitle', { from, to })}
          desc={k('chartDesc')}
          items={summary.rows.map((r) => ({ key: r.paymentId, label: labels.payment(r.paymentId), value: r.amount }))}
          format={fmt.compact}
          full={fmt.amount}
          valueHeader={k('amount')}
        />
        <DataTable caption={k('caption', { from, to })} columns={columns} rows={summary.rows} rowKey={(r) => r.paymentId} initialSort={{ key: 'amount', dir: 'desc' }} />
      </div>
      <p className="ra-note" data-testid="ra-payment-total">
        {k('total', { amount: fmt.amount(summary.total) })}
      </p>
      <div className="table-wrap" role="region" aria-label={k('recentCaption', { date: to })} tabIndex={0}>
        <table className="ra-table">
          <caption>{k('recentCaption', { date: to })}</caption>
          <thead>
            <tr>
              <th scope="col">{k('method')}</th>
              {recent.dates.map((d) => (
                <th key={d} scope="col" className="num">
                  {d.slice(5)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {recent.rows.map((r) => (
              <tr key={r.paymentId}>
                <th scope="row">{labels.payment(r.paymentId)}</th>
                {r.values.map((v, i) => (
                  <td key={recent.dates[i]} className="num">
                    {fmt.amount(v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
