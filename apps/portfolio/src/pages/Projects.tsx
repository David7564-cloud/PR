import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FilterBar } from '@shared/components/FilterBar';
import { ProjectCard } from '@shared/components/ProjectCard';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { categoriesIn, filterEntries, focusAreasIn, stacksIn, type FilterState } from '@shared/registry/filter';
import type { ProjectType } from '@shared/registry/constants';
import { registry } from '../registry';
import './pages.css';

type Selection = ProjectType | 'all';
const choices: Selection[] = ['all','live-demo','case-study'];

export function Projects() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const param = params.get('type');
  const type:Selection = param === 'live-demo' || param === 'case-study' ? param : 'all';
  const [filters, setFilters] = useState<FilterState>({ category: 'all', focus: 'all', query: '', stack: '' });
  const filter = useMemo(() => ({ ...filters, type }), [filters,type]);
  const shown = useMemo(() => filterEntries(registry.entries, filter), [filter]);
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
          const count=registry.entries.filter(e=>id==='all'||e.type===id).length;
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
