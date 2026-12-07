import { useI18n } from '@shared/i18n/I18nProvider';

/** 직전 기간 대비 순위 변동. 기호·색은 보조이고, 같은 뜻의 문장을 화면 읽기용으로 함께 둔다. */
export function RankChange({ rank, prevRank }: { rank: number; prevRank: number | null }) {
  const { t } = useI18n();
  if (prevRank === null) return <span className="ra-rank-new">{t('revenueAnalytics.rank.new')}</span>;
  const delta = prevRank - rank;
  if (delta === 0)
    return (
      <span className="muted">
        <span aria-hidden="true">-</span>
        <span className="sr-only">{t('revenueAnalytics.rank.same')}</span>
      </span>
    );
  const n = Math.abs(delta);
  return (
    <span className={delta > 0 ? 'ra-up' : 'ra-down'}>
      <span aria-hidden="true">{`${delta > 0 ? '▲' : '▼'}${n}`}</span>
      <span className="sr-only">{t(delta > 0 ? 'revenueAnalytics.rank.up' : 'revenueAnalytics.rank.down', { n })}</span>
    </span>
  );
}
