import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErrorBoundary } from '@shared/components/ErrorBoundary';
import { EmptyState, ErrorState, LoadingState, NotFoundView } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useDocumentTitle } from '@shared/lib/document-title';
import { demoLoaders } from '../demos';
import { findEntry } from '../registry';
import './pages.css';

export function DemoHost() {
  const { id = '' } = useParams();
  const { t, loc } = useI18n();
  const entry = findEntry(id);
  const loader = demoLoaders[id];
  const found = entry !== undefined && entry.type === 'live-demo';
  useDocumentTitle(found ? loc(entry.title) : t('states.notFoundTitle'));
  // lazy() 는 실패한 import 결과를 캐시하므로, 다시 시도할 때는 attempt 를 올려 새 lazy 컴포넌트를 만든다.
  const [attempt, setAttempt] = useState(0);
  const Demo = useMemo(() => (loader ? lazy(loader) : null), [loader, attempt]);
  if (!found) return <NotFoundView />;
  return (
    <section className="container page">
      <Link to={`/projects/${entry.id}`} className="muted">
        ← {t('common.back')}
      </Link>
      <h1>{loc(entry.title)}</h1>
      {Demo ? (
        <ErrorBoundary
          fallback={(reset) => (
            <ErrorState
              onRetry={() => {
                setAttempt((a) => a + 1);
                reset();
              }}
            />
          )}
        >
          <Suspense fallback={<LoadingState />}>
            <Demo />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <EmptyState title={t('demo.notReady')} body={loc(entry.summary)} />
      )}
    </section>
  );
}
