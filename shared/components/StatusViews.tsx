import { Link } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useDocumentTitle } from '@shared/lib/document-title';

export function LoadingState() {
  const { t } = useI18n();
  return (
    <div className="state" role="status" aria-live="polite">
      <div className="skeleton" />
      <div className="skeleton short" />
      <span className="sr-only">{t('states.loading')}</span>
    </div>
  );
}

export function EmptyState({ title, body }: { title?: string; body?: string }) {
  const { t } = useI18n();
  return (
    <div className="state" data-testid="empty-state">
      <h3>{title ?? t('states.emptyTitle')}</h3>
      <p className="muted">{body ?? t('states.emptyBody')}</p>
    </div>
  );
}

export function ErrorState({ onRetry }: { onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="state" role="alert">
      <h3>{t('states.errorTitle')}</h3>
      <p className="muted">{t('states.errorBody')}</p>
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          {t('states.retry')}
        </button>
      )}
    </div>
  );
}

export function NotFoundView() {
  const { t } = useI18n();
  useDocumentTitle(t('states.notFoundTitle'));
  return (
    <section className="container page">
      <h1>{t('states.notFoundTitle')}</h1>
      <p className="muted">{t('states.notFoundBody')}</p>
      <Link className="btn" to="/">
        {t('states.goHome')}
      </Link>
    </section>
  );
}
