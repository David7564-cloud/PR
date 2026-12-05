import { Link } from 'react-router-dom';
import { skillsByLevel, LEVEL_ORDER } from '@shared/content/skills';
import { useI18n } from '@shared/i18n/I18nProvider';
import { findEntry } from '../../registry';
import '../pages.css';

export function SkillsPanel() {
  const { t, loc } = useI18n();
  return (
    <section aria-labelledby="ai-panel-h">
      <h2 id="ai-panel-h">{t('skills.title')}</h2>
      <p className="notice">{t('aiTech.assistNotice')}</p>
      <div className="matrix-wrap">
        <table className="matrix">
          <caption>{t('skills.rulesCaption')}</caption>
          <tbody>
            {LEVEL_ORDER.map((l) => (
              <tr key={l}>
                <th scope="row">{t(`skills.levels.${l}`)}</th>
                <td>{t(`skills.levelRules.${l}`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {skillsByLevel().map((g) => (
        <section key={g.level} aria-label={t(`skills.levels.${g.level}`)} className="skill-group">
          <h3>{t(`skills.levels.${g.level}`)}</h3>
          <div className="skill-cards">
            {g.items.map((s) => {
              const linked = s.projects.map((id) => findEntry(id)).filter((e) => e !== undefined);
              return (
                <article key={s.id} className="panel" aria-labelledby={`skill-${s.id}`}>
                  <h4 id={`skill-${s.id}`}>{loc(s.name)}</h4>
                  <span className="badge">{t(`skills.levels.${s.level}`)}</span>
                  <p>{loc(s.purpose)}</p>
                  <dl className="case-steps">
                    <div><dt>{t('skills.scope')}</dt><dd>{loc(s.scope)}</dd></div>
                    <div><dt>{t('skills.evidence')}</dt><dd>{loc(s.evidence)}</dd></div>
                    <div><dt>{t('skills.limits')}</dt><dd>{loc(s.limits)}</dd></div>
                  </dl>
                  {linked.length > 0 && (
                    <div className="badges">
                      {linked.map((e) => (
                        <Link key={e.id} className="badge" to={`/projects/${e.id}`}>{loc(e.title)}</Link>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </section>
  );
}
