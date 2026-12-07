import { useId, useMemo, useState } from 'react';
import { DataTable, type Column } from '@shared/components/DataTable';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { BENCHMARK_DAYS, NEW_CONTENT_DAYS, NEW_WINDOWS, TIER_FAST, TIER_STEADY, type Catalog, type FactRow, type NewWindow } from '../domain';
import { newContent, TIERS, type NewContentRow, type Tier } from '../insights';
import { useFormat } from './format';

export function TierBadge({ tier }: { tier: Tier }) {
  const { t } = useI18n();
  return <span className={`badge ra-tier ra-tier-${tier}`}>{t(`revenueAnalytics.tiers.${tier}`)}</span>;
}

/** 신규 콘텐츠: 공개 후 N일 누적과 자체 정의 출발 지수 구간. 규칙은 화면에 그대로 적는다. */
export function NewContent({ rows, catalog, asOf }: { rows: readonly FactRow[]; catalog: Catalog; asOf: string }) {
  const { t } = useI18n();
  const fmt = useFormat();
  const [n, setN] = useState<NewWindow>(14);
  const ruleId = useId();
  const list = useMemo(() => newContent(rows, catalog.contents, asOf, n), [rows, catalog, asOf, n]);
  const rule: Record<Tier, string> = {
    fast: t('revenueAnalytics.newContent.ruleFast', { value: TIER_FAST }),
    steady: t('revenueAnalytics.newContent.ruleSteady', { low: TIER_STEADY, high: TIER_FAST }),
    slow: t('revenueAnalytics.newContent.ruleSlow', { value: TIER_STEADY }),
    pending: t('revenueAnalytics.newContent.rulePending', { days: n }),
  };
  const columns: Column<NewContentRow>[] = [
    { key: 'name', header: t('revenueAnalytics.newContent.name'), sortValue: (r) => r.name },
    { key: 'type', header: t('revenueAnalytics.ranking.type'), sortValue: (r) => r.type, render: (r) => t(`revenueAnalytics.contentTypes.${r.type}`) },
    { key: 'release', header: t('revenueAnalytics.newContent.release'), sortValue: (r) => r.releaseDate },
    { key: 'elapsed', header: t('revenueAnalytics.newContent.elapsed'), sortValue: (r) => r.elapsed, align: 'right' },
    { key: 'cumulative', header: t('revenueAnalytics.newContent.cumulative', { days: n }), sortValue: (r) => r.cumulative, render: (r) => fmt.amount(r.cumulative), align: 'right' },
    { key: 'index', header: t('revenueAnalytics.newContent.index'), sortValue: (r) => r.index ?? -1, render: (r) => (r.index === null ? '-' : r.index.toFixed(2)), align: 'right' },
    { key: 'tier', header: t('revenueAnalytics.newContent.tier'), sortValue: (r) => TIERS.indexOf(r.tier), render: (r) => <TierBadge tier={r.tier} /> },
  ];
  return (
    <div className="ra-new">
      <label className="ra-inline">
        {t('revenueAnalytics.newContent.window')}
        <select value={n} onChange={(e) => setN(Number(e.target.value) as NewWindow)}>
          {NEW_WINDOWS.map((d) => (
            <option key={d} value={d}>
              {t('revenueAnalytics.newContent.days', { days: d })}
            </option>
          ))}
        </select>
      </label>
      <section className="ra-rule panel" aria-labelledby={ruleId} data-testid="ra-tier-rule">
        <h3 id={ruleId}>{t('revenueAnalytics.newContent.ruleTitle')}</h3>
        <p>{t('revenueAnalytics.newContent.ruleIntro', { window: NEW_CONTENT_DAYS, bench: BENCHMARK_DAYS })}</p>
        <ul>
          {TIERS.map((tier) => (
            <li key={tier}>
              <TierBadge tier={tier} /> {rule[tier]}
            </li>
          ))}
        </ul>
        <p className="muted">{t('revenueAnalytics.newContent.ruleNote')}</p>
      </section>
      <DataTable
        caption={t('revenueAnalytics.newContent.caption', { date: asOf })}
        columns={columns}
        rows={list}
        rowKey={(r) => r.contentId}
        empty={<EmptyState title={t('revenueAnalytics.newContent.empty', { window: NEW_CONTENT_DAYS })} />}
      />
    </div>
  );
}
