import { useI18n } from '@shared/i18n/I18nProvider';
import { ALL, PERIODS, type Catalog, type Filters, type Period } from '../domain';

/** 기간·유통 채널·콘텐츠 유형 필터. 개요·랭킹·신규 콘텐츠·프로모션 탭이 함께 쓴다. */
export function FilterBar({ catalog, value, onChange }: { catalog: Catalog; value: Filters; onChange: (f: Filters) => void }) {
  const { t } = useI18n();
  const types = [...new Set(catalog.contents.map((c) => c.type))].sort();
  return (
    <div className="ra-filters" role="group" aria-label={t('revenueAnalytics.filters.label')}>
      <label>
        {t('revenueAnalytics.filters.period')}
        <select value={value.period} onChange={(e) => onChange({ ...value, period: Number(e.target.value) as Period })}>
          {PERIODS.map((p) => (
            <option key={p} value={p}>
              {t('revenueAnalytics.filters.days', { days: p })}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('revenueAnalytics.filters.channel')}
        <select value={value.channel} onChange={(e) => onChange({ ...value, channel: e.target.value })}>
          <option value={ALL}>{t('revenueAnalytics.filters.all')}</option>
          {catalog.channels.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('revenueAnalytics.filters.type')}
        <select value={value.type} onChange={(e) => onChange({ ...value, type: e.target.value })}>
          <option value={ALL}>{t('revenueAnalytics.filters.all')}</option>
          {types.map((ty) => (
            <option key={ty} value={ty}>
              {t(`revenueAnalytics.contentTypes.${ty}`)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
