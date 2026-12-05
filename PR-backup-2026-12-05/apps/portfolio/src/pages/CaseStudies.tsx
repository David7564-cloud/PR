import { ProjectCard } from '@shared/components/ProjectCard';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { registry } from '../registry';
import './pages.css';

export function CaseStudies() {
  const { t } = useI18n();
  const withDemo = registry.entries.filter((e) => e.type === 'live-demo');
  const cards = registry.entries.filter((e) => e.type === 'case-study');
  return (
    <section className="container page">
      <header className="page-head">
        <h1>{t('cases.title')}</h1>
        <p className="muted">{t('cases.subtitle')}</p>
      </header>
      {registry.entries.length === 0 && <EmptyState title={t('cases.empty')} />}
      {withDemo.length > 0 && (
        <>
          <h2>{t('cases.withDemo')}</h2>
          <div className="grid-cards">
            {withDemo.map((e) => (
              <ProjectCard key={e.id} entry={e} />
            ))}
          </div>
        </>
      )}
      {cards.length > 0 && (
        <>
          <h2 className="spaced">{t('cases.cardOnly')}</h2>
          <div className="grid-cards">
            {cards.map((e) => (
              <ProjectCard key={e.id} entry={e} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
