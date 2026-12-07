import { useId, useMemo, useState } from 'react';
import { BarChart } from '@shared/components/charts';
import { DataTable, type Column } from '@shared/components/DataTable';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { CampaignInfo, Catalog, FactRow } from '../domain';
import { campaignEffects, type CampaignEffect } from '../insights';
import { useFormat } from './format';
import { useLabels } from './labels';

export interface CampaignsProps {
  /** 필터 전 전체 행(캠페인마다 자기 콘텐츠·채널 시리즈를 쓴다) */
  rows: FactRow[];
  catalog: Catalog;
  asOf: string;
  /** 필터 조건에 맞는 캠페인 */
  campaigns: readonly CampaignInfo[];
}

/** 프로모션 전후 효과: 측정 방법·한계를 먼저 보이고, 표와 선택한 캠페인의 전후 일평균 막대를 보인다. */
export function Campaigns({ rows, catalog, asOf, campaigns }: CampaignsProps) {
  const { t } = useI18n();
  const fmt = useFormat();
  const list = useMemo(
    () => campaignEffects(rows, campaigns, catalog.contents, catalog.dataStart, asOf),
    [rows, catalog, campaigns, asOf],
  );
  const [selected, setSelected] = useState('');
  const methodId = useId();
  const current = list.find((e) => e.campaignId === selected) ?? list.find((e) => e.status === 'ok') ?? null;
  const channelName = useLabels().channel;
  const avg = (v: number | null) => (v === null ? '-' : fmt.amount(v));
  const columns: Column<CampaignEffect>[] = [
    { key: 'name', header: t('revenueAnalytics.campaigns.content'), sortValue: (e) => e.name },
    { key: 'channel', header: t('revenueAnalytics.campaigns.channel'), sortValue: (e) => channelName(e.channelId) },
    { key: 'kind', header: t('revenueAnalytics.campaigns.kind'), sortValue: (e) => e.kind, render: (e) => t(`revenueAnalytics.campaigns.kinds.${e.kind}`) },
    { key: 'period', header: t('revenueAnalytics.campaigns.period'), sortValue: (e) => e.start, render: (e) => t('revenueAnalytics.campaigns.periodValue', { start: e.start, end: e.end, days: e.days }) },
    { key: 'pre', header: t('revenueAnalytics.campaigns.pre'), sortValue: (e) => e.pre ?? -1, render: (e) => avg(e.pre), align: 'right' },
    { key: 'during', header: t('revenueAnalytics.campaigns.during'), sortValue: (e) => e.during, render: (e) => avg(e.during), align: 'right' },
    { key: 'post', header: t('revenueAnalytics.campaigns.post'), sortValue: (e) => e.post ?? -1, render: (e) => avg(e.post), align: 'right' },
    { key: 'uplift', header: t('revenueAnalytics.campaigns.uplift'), sortValue: (e) => e.uplift ?? -1e9, render: (e) => fmt.pct(e.uplift), align: 'right' },
    { key: 'status', header: t('revenueAnalytics.campaigns.status'), sortValue: (e) => e.status, render: (e) => t(`revenueAnalytics.campaigns.statuses.${e.status}`) },
  ];
  const bars = current
    ? [
        { label: t('revenueAnalytics.campaigns.phases.pre'), value: current.pre },
        { label: t('revenueAnalytics.campaigns.phases.during'), value: current.during },
        { label: t('revenueAnalytics.campaigns.phases.post'), value: current.post },
      ].flatMap((b) => (b.value === null ? [] : [{ label: b.label, value: b.value }]))
    : [];
  return (
    <div className="ra-campaigns">
      <section className="ra-rule panel" aria-labelledby={methodId} data-testid="ra-campaign-method">
        <h3 id={methodId}>{t('revenueAnalytics.campaigns.methodTitle')}</h3>
        <p>{t('revenueAnalytics.campaigns.method')}</p>
        <p className="muted">{t('revenueAnalytics.campaigns.limit')}</p>
      </section>
      <DataTable
        caption={t('revenueAnalytics.campaigns.caption')}
        columns={columns}
        rows={list}
        rowKey={(e) => e.campaignId}
        empty={<EmptyState title={t('revenueAnalytics.campaigns.empty')} />}
      />
      {current && (
        <>
          <label className="ra-inline">
            {t('revenueAnalytics.campaigns.select')}
            <select value={current.campaignId} onChange={(e) => setSelected(e.target.value)}>
              {list.map((e) => (
                <option key={e.campaignId} value={e.campaignId}>
                  {`${e.name} · ${channelName(e.channelId)} · ${e.start}`}
                </option>
              ))}
            </select>
          </label>
          <BarChart title={t('revenueAnalytics.campaigns.chartTitle', { name: current.name })} data={bars} format={fmt.compact} tableFormat={fmt.amount} height={200} />
        </>
      )}
    </div>
  );
}
