import { Link } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { CategoryTag, KindBadge, WipBadge } from './Badge';
import { CategoryViz } from './CategoryViz';

export function ProjectCard({ entry }: { entry: RegistryEntry }) {
  const { t, loc } = useI18n();
  const isCase = entry.type === 'case-study';
  const hasLive = !isCase && entry.features.some((f) => f.kind === 'live');
  const hasSim = !isCase && entry.features.some((f) => f.kind === 'simulated');
  return (
    <article className="card" data-testid="project-card" data-id={entry.id}>
      <div className="card-viz">
        <CategoryViz category={entry.category} />
      </div>
      <div className="card-body">
        <CategoryTag category={entry.category} />
        <h3>{loc(entry.title)}</h3>
        <p>{loc(entry.summary)}</p>
        <div className="badges">
          {!entry.ready && <WipBadge />}
          {isCase && (
            <span className="badge" data-testid="case-badge">
              {t('type.case-study')}
            </span>
          )}
          {hasLive && <KindBadge kind="live" />}
          {hasSim && <KindBadge kind="simulated" />}
          {entry.stack.slice(0, 3).map((s) => (
            <span key={s} className="badge">
              {s}
            </span>
          ))}
        </div>
        {entry.aiUsage[0] && (
          <p>
            {t('common.aiPrefix')} {loc(entry.aiUsage[0].text)}
          </p>
        )}
        <div className="card-actions">
          <Link to={`/projects/${entry.id}`}>{t('common.viewDetail')}</Link>
          {entry.route && <Link to={entry.route}>{t('common.liveDemo')} →</Link>}
          <Link to={`/projects/${entry.id}?section=architecture`}>{t('common.architecture')}</Link>
        </div>
      </div>
    </article>
  );
}
