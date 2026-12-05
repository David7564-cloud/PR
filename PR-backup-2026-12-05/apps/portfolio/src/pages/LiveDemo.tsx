import { Breadcrumbs } from '@shared/components/Breadcrumbs';
import { ProjectCard } from '@shared/components/ProjectCard';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { registry } from '../registry';
import './pages.css';

export function LiveDemo() {
  const { t } = useI18n();
  const demos = registry.entries.filter((e) => e.type === 'live-demo');
  return (
    <section className="container page">
      <Breadcrumbs items={[{ label: t('nav.projects'), to: '/projects' }, { label: t('demo.title') }]} />
      <header className="page-head">
        <h1>{t('demo.title')}</h1>
        <p className="muted">{t('demo.subtitle')}</p>
      </header>
      {demos.length === 0 ? (
        <EmptyState title={t('demo.empty')} />
      ) : (
        <div className="grid-cards">
          {demos.map((e) => (
            <ProjectCard key={e.id} entry={e} />
          ))}
        </div>
      )}
    </section>
  );
}
