import type { ReactNode } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { Kpis } from '../aggregate';
import { pctChange } from '../domain';
import { useFormat } from './format';

function Cell({ id, label, value, note }: { id: string; label: string; value: string; note?: ReactNode }) {
  return (
    <li className="ra-kpi panel" data-testid={`ra-kpi-${id}`}>
      <span>{label}</span>
      <b>{value}</b>
      {note && <small className="muted">{note}</small>}
    </li>
  );
}

/** 분석 탭 위의 KPI 6칸. 모든 분석 탭이 같은 조건의 같은 값을 본다. */
export function KpiStrip({ kpis, prevTotal }: { kpis: Kpis; prevTotal: number }) {
  const { t } = useI18n();
  const fmt = useFormat();
  const change = pctChange(kpis.total, prevTotal);
  const k = (key: string) => t(`revenueAnalytics.kpi6.${key}`);
  return (
    <>
      <ul className="ra-kpis ra-kpis-6" aria-label={k('label')}>
        <Cell
          id="total"
          label={k('total')}
          value={fmt.amount(kpis.total)}
          note={change !== null && (
            <>
              <span className={change > 0 ? 'ra-up' : change < 0 ? 'ra-down' : undefined}>{fmt.pct(change)}</span> {k('vsPrev')}
            </>
          )}
        />
        <Cell id="avg" label={k('avg')} value={fmt.amount(kpis.dailyAvg)} />
        <Cell id="peak" label={k('peak')} value={kpis.peak ? fmt.amount(kpis.peak.amount) : k('peakNone')} note={kpis.peak?.date} />
        <Cell id="days" label={k('days')} value={t('revenueAnalytics.kpi6.daysValue', { days: kpis.days })} />
        <Cell id="buyers" label={k('buyers')} value={fmt.amount(kpis.buyers)} />
        <Cell id="arppu" label={k('arppu')} value={kpis.arppu === null ? '-' : fmt.amount(kpis.arppu)} />
      </ul>
      <p className="muted ra-method">{k('notes')}</p>
    </>
  );
}
