import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FilterBar } from '@shared/components/FilterBar';
import { ProjectCard } from '@shared/components/ProjectCard';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useDocumentTitle } from '@shared/lib/document-title';
import { categoriesIn, filterEntries, focusAreasIn, stacksIn, type FilterState } from '@shared/registry/filter';
import type { ProjectType } from '@shared/registry/constants';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { registry } from '../registry';
import './pages.css';

type Selection = ProjectType | 'all';
const choices: Selection[] = ['all','live-demo','case-study'];
/** 칩 기준: case-study 는 STAR 사례가 있는 프로젝트. type 값 자체는 바꾸지 않는다. */
const matches = (e: RegistryEntry, id: Selection) => id === 'all' || (id === 'case-study' ? e.caseStudy !== undefined : e.type === id);

export function Projects() {
  const { t } = useI18n();
  useDocumentTitle(t('projects.title'));
  const [params, setParams] = useSearchParams();
  const param = params.get('type');
  const type:Selection = param === 'live-demo' || param === 'case-study' ? param : 'all';
  const [filters, setFilters] = useState<FilterState>({ category: 'all', focus: 'all', query: '', stack: '' });
  const filter = useMemo(() => ({ ...filters, type: 'all' as const }), [filters]);
  const shown = useMemo(() => filterEntries(registry.entries, filter).filter((e) => matches(e, type)), [filter, type]);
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
          const count=registry.entries.filter(e=>matches(e,id)).length;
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
