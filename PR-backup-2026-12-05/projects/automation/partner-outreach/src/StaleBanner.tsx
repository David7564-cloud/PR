import { useI18n } from '@shared/i18n/I18nProvider';

/** 다시 읽기에 실패했지만 이전 데이터가 있을 때: 화면은 그대로 두고 위에 알림과 다시 시도를 보인다. */
export function StaleBanner({ onRetry, testId = 'po-stale' }: { onRetry: () => void; testId?: string }) {
  const { t } = useI18n();
  return (
    <div className="po-stale" role="alert" data-testid={testId}>
      <span>{t('partnerOutreach.refreshFailed')}</span>
      <button type="button" className="po-link" onClick={onRetry}>
        {t('states.retry')}
      </button>
    </div>
  );
}
