import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { CategoryTag, WipBadge } from './Badge';
import { screenFor } from './screens';
import { StatusBadges } from './StatusBadges';
import { outcomes } from '@shared/content/impact';
import { projectCopy } from '@shared/content/project-copy';

export function ProjectCard({ entry }: { entry: RegistryEntry }) {
  const { t, loc, lang } = useI18n();
  const [broken, setBroken] = useState(false);
  const isCase = entry.type === 'case-study';
  const shot = isCase ? undefined : screenFor(entry.id, lang);
  const copy = projectCopy[entry.id];
  const role = copy?.role ?? entry.contribution.problem[0] ?? entry.contribution.design[0];
  const outcome = outcomes.find(x=>x.id===entry.id);
  const baseline = entry.id==='partner-outreach';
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
        <p className="project-summary">{loc(copy?.summary ?? entry.summary)}</p>
        {outcome && <div className={baseline?'project-kpi baseline':'project-kpi'} data-testid="project-kpi">
          <span className="project-kpi-label">{baseline?(lang==='ko'?'개선 전 업무 기준':'Before improvement'):loc(outcome.title)}</span>
          <strong className="project-kpi-value">{outcome.value}{baseline?(lang==='ko'?'분':' min'):''}</strong>
          <span className="project-kpi-detail">{loc(outcome.detail)}</span>
          <small>{lang==='ko'?'본인 제공 수치 · 독립 검증 전':'Self-reported · not independently verified'}</small>
        </div>}
        <dl className="card-facts">
          <dt>{t('card.problem')}</dt>
          <dd>{loc(copy?.problem ?? entry.problem)}</dd>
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
          {entry.caseStudy && (
            <span className="badge" data-testid="star-badge">
              {t('card.starCase')}
            </span>
          )}
        </div>
        <StatusBadges status={entry.status} />
        <div className="card-actions">
          <Link to={`/projects/${entry.id}`}>{t('common.viewDetail')}</Link>
          {entry.route && <Link to={entry.route}>{t('common.liveDemo')} →</Link>}
          {entry.caseStudy && <Link to={`/projects/${entry.id}?view=case`}>{t('card.viewCase')} →</Link>}
        </div>
      </div>
    </article>
  );
}
