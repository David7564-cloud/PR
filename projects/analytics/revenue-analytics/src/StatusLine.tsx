import { useI18n } from '@shared/i18n/I18nProvider';
import { qualityIssues, type IngestLog } from '../domain';

/** 분석 탭 위 한 줄: 기준일·금액 단위, 아직 적재하지 않은 날 안내, 최근 적재의 품질 경고. */
export function StatusLine({ asOf, latestIngest, pendingDays }: { asOf: string; latestIngest: IngestLog | null; pendingDays: number }) {
  const { t } = useI18n();
  const issues = latestIngest ? qualityIssues(latestIngest.counts) : 0;
  return (
    <div className="ra-status">
      <p className="ra-asof">
        <b data-testid="ra-asof">{t('revenueAnalytics.asOf', { date: asOf })}</b> <span className="muted">· {t('revenueAnalytics.unitNote')}</span>
      </p>
      {pendingDays > 0 && (
        <p className="ra-note" data-testid="ra-pending">
          {t('revenueAnalytics.pending', { days: pendingDays })}
        </p>
      )}
      {issues > 0 && (
        <p className="ra-warn" role="note" data-testid="ra-quality">
          {t('revenueAnalytics.qualityWarn', { count: issues })}
        </p>
      )}
    </div>
  );
}
