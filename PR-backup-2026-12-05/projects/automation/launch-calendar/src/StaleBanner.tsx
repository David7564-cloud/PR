import { useI18n } from '@shared/i18n/I18nProvider';

/** 다시 읽기에 실패했지만 이전 데이터가 있을 때: 목록은 그대로 두고 위에 알림과 다시 시도를 보인다. */
export function StaleBanner({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="lc-stale" role="alert">
      <span>{t('launchCalendar.refreshFailed')}</span>
      <button type="button" className="lc-link" onClick={onRetry}>
        {t('states.retry')}
      </button>
    </div>
  );
}
