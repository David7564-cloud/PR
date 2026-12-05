import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { CategoryTag, WipBadge } from './Badge';
import { screenFor } from './screens';
import { StatusBadges } from './StatusBadges';

export function ProjectCard({ entry }: { entry: RegistryEntry }) {
  const { t, loc, lang } = useI18n();
  const [broken, setBroken] = useState(false);
  const isCase = entry.type === 'case-study';
  const shot = isCase ? undefined : screenFor(entry.id, lang);
  const role = entry.contribution.problem[0] ?? entry.contribution.design[0];
  return (
    <article className="card" data-testid="project-card" data-id={entry.id}>
      {shot && !broken && (
        <div className="card-shot">
          <img src={shot} alt={t('card.screenAlt', { title: loc(entry.title) })} loading="lazy" onError={() => setBroken(true)} />
        </div>
      )}
      <div className="card-body">
        <CategoryTag category={entry.category} />
        <h3>{loc(entry.title)}</h3>
        <p>{loc(entry.summary)}</p>
        <dl className="card-facts">
          <dt>{t('card.problem')}</dt>
          <dd>{loc(entry.problem)}</dd>
          <dt>{t('card.features')}</dt>
          <dd>
            <ul>
              {entry.features.slice(0, 3).map((f) => (
                <li key={f.id}>{loc(f.label)}</li>
              ))}
            </ul>
          </dd>
          {role && (
            <>
              <dt>{t('card.role')}</dt>
              <dd>{loc(role)}</dd>
            </>
          )}
        </dl>
        <div className="badges">
          {!entry.ready && <WipBadge />}
          {isCase && (
            <span className="badge" data-testid="case-badge">
              {t('type.case-study')}
            </span>
          )}
        </div>
        <StatusBadges status={entry.status} />
        <div className="card-actions">
          <Link to={`/projects/${entry.id}`}>{t('common.viewDetail')}</Link>
          {entry.route && <Link to={entry.route}>{t('common.liveDemo')} →</Link>}
        </div>
      </div>
    </article>
  );
}
