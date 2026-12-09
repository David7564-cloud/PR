import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FilterBar } from '@shared/components/FilterBar';
import { ProjectCard } from '@shared/components/ProjectCard';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useDocumentTitle } from '@shared/lib/document-title';
import { categoriesIn, filterEntries, focusAreasIn, stacksIn, type FilterState } from '@shared/registry/filter';
import type { ProjectType } from '@shared/registry/constants';
import { featuredProjects } from '../profile';
import { registry } from '../registry';
import './pages.css';

type Selection = ProjectType | 'all';
const choices: Selection[] = ['all','live-demo','case-study'];
const projectsByType = {
  all: registry.entries,
  'live-demo': registry.entries.filter((entry) => entry.type === 'live-demo'),
  'case-study': featuredProjects(registry.entries).filter((entry) => entry.caseStudy !== undefined),
};

export function Projects() {
  const { t } = useI18n();
  useDocumentTitle(t('projects.title'));
  const [params, setParams] = useSearchParams();
  const param = params.get('type');
  const type:Selection = param === 'live-demo' || param === 'case-study' ? param : 'all';
  const [filters, setFilters] = useState<FilterState>({ category: 'all', focus: 'all', query: '', stack: '' });
  const filter = useMemo(() => ({ ...filters, type: 'all' as const }), [filters]);
  const shown = useMemo(() => filterEntries(projectsByType[type], filter), [filter, type]);
  const choose = (next:Selection) => {
    const nextParams = new URLSearchParams(params);
    if(next==='all') nextParams.delete('type'); else nextParams.set('type',next);
    setParams(nextParams);
  };
  return (
    <section className="container page">
      <header className="page-head">
        <h1>{t('projects.title')}</h1>
        <p className="muted">{t('projects.subtitle')}</p>
      </header>
      <div className="project-types" role="group" aria-label={t('projects.typeGroup')}>
        {choices.map(id=>{
          const count = projectsByType[id].length;
          return <button key={id} type="button" className="chip project-type" aria-pressed={type===id} onClick={()=>choose(id)} data-testid={'project-type-'+id}>
            <span>{id==='all'?t('projects.allTypes'):id==='case-study'?t('projects.caseTypes'):t('type.live-demo')}</span>
            <strong>{count}</strong>
          </button>;
        })}
      </div>
      <FilterBar
        categories={categoriesIn(registry.entries)}
        focusAreas={focusAreasIn(registry.entries)}
        stacks={stacksIn(registry.entries)}
        value={filter}
        onChange={setFilters}
      />
      <h2 className="sr-only">{t('projects.listHeading')}</h2>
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
