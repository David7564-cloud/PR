import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FilterBar } from '@shared/components/FilterBar';
import { ProjectCard } from '@shared/components/ProjectCard';
import { RoiSimulator } from '@shared/components/RoiSimulator';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { categoriesIn, filterEntries, type FilterState } from '@shared/registry/filter';
import { registry } from '../registry';
import './pages.css';

const STAT_TILES = [
  ['liveDemos', 'home.statLiveDemos'],
  ['projects', 'home.statProjects'],
  ['categories', 'home.statCategories'],
  ['features', 'home.statFeatures'],
  ['automations', 'home.statAutomations'],
] as const;

export function Home() {
  const { t } = useI18n();
  const { entries, stats } = registry;
  const [filter, setFilter] = useState<FilterState>({ category: 'all', query: '' });
  const shown = useMemo(
    () => filterEntries([...entries].sort((a, b) => Number(b.featured) - Number(a.featured)), filter),
    [entries, filter],
  );

  return (
    <div className="container">
      <section className="hero">
        <div>
          <div className="kicker">{t('home.kicker')}</div>
          <h1>{t('home.title')}</h1>
          <p>{t('home.subtitle')}</p>
          <div className="hero-actions">
            <Link className="btn" to="/demo">
              {t('home.ctaDemo')} →
            </Link>
            <Link className="btn btn-ghost" to="/case-studies">
              {t('home.ctaCases')}
            </Link>
          </div>
        </div>
        <div className="hero-art panel">
          <div className="label">{t('home.workflowLabel')}</div>
          <svg viewBox="0 0 300 120" role="img" aria-label={t('home.workflowLabel')}>
            <path className="viz-edge" d="M52 60H72M130 60H150M208 60H228M262 78V100H30V78" />
            <rect className="viz-node" x={4} y={44} width={48} height={32} rx={6} />
            <text className="viz-text" x={28} y={64} textAnchor="middle">{t('home.art.input')}</text>
            <rect className="viz-node" x={72} y={40} width={58} height={40} rx={6} />
            <text className="viz-text" x={101} y={64} textAnchor="middle">{t('home.art.agent')}</text>
            <rect className="viz-node" x={150} y={44} width={58} height={32} rx={6} />
            <text className="viz-text" x={179} y={64} textAnchor="middle">{t('home.art.validate')}</text>
            <rect className="viz-node" x={228} y={44} width={68} height={32} rx={6} />
            <text className="viz-text" x={262} y={64} textAnchor="middle">{t('home.art.output')}</text>
            <text className="viz-text" x={150} y={114} textAnchor="middle" opacity={0.7}>{t('home.art.feedback')}</text>
          </svg>
        </div>
      </section>

      <section className="bento" aria-label={t('home.overview')}>
        {STAT_TILES.map(([key, label]) => (
          <div key={key} className="tile stat panel" data-testid={`stat-${key}`}>
            <b>{stats[key]}</b>
            <small>{t(label)}</small>
          </div>
        ))}
        <div className="tile tile-wide panel">
          <div className="tag">{t('home.stackLabel')}</div>
          <ul className="stack-list">
            {stats.stack.slice(0, 12).map((s) => (
              <li key={s.name}>{s.name}</li>
            ))}
          </ul>
        </div>
        <div className="tile tile-roi panel">
          <div className="tag">{t('home.roiLabel')}</div>
          <RoiSimulator compact />
        </div>
      </section>

      <div className="section-head">
        <h2>{t('home.featured')}</h2>
        <FilterBar categories={categoriesIn(entries)} value={filter} onChange={setFilter} />
      </div>
      {shown.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid-cards">
          {shown.map((e) => (
            <ProjectCard key={e.id} entry={e} />
          ))}
        </div>
      )}
    </div>
  );
}
