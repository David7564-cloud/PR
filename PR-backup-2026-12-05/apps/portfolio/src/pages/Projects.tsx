import { useMemo, useState } from 'react';
import { FilterBar } from '@shared/components/FilterBar';
import { ProjectCard } from '@shared/components/ProjectCard';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { categoriesIn, filterEntries, focusAreasIn, stacksIn, typesIn, type FilterState } from '@shared/registry/filter';
import { registry } from '../registry';
import './pages.css';

export function Projects() {
  const { t } = useI18n();
  const [filter, setFilter] = useState<FilterState>({ category: 'all', focus: 'all', query: '', type: 'all', stack: '' });
  const shown = useMemo(() => filterEntries(registry.entries, filter), [filter]);
  return (
    <section className="container page">
      <header className="page-head">
        <h1>{t('projects.title')}</h1>
        <p className="muted">{t('projects.subtitle')}</p>
      </header>
      <FilterBar
        categories={categoriesIn(registry.entries)}
        focusAreas={focusAreasIn(registry.entries)}
        types={typesIn(registry.entries)}
        stacks={stacksIn(registry.entries)}
        value={filter}
        onChange={setFilter}
      />
      <p className="muted" aria-live="polite" data-testid="result-count">
        {t('projects.resultCount', { count: shown.length })}
      </p>
      {shown.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid-cards">
          {shown.map((e) => (
            <ProjectCard key={e.id} entry={e} />
          ))}
        </div>
      )}
    </section>
  );
}
