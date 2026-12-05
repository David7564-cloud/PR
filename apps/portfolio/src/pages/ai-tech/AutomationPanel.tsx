import { Link } from 'react-router-dom';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { CAPABILITIES } from '@shared/registry/constants';
import { registry } from '../../registry';
import '../pages.css';

export function AutomationPanel() {
  const { t, loc } = useI18n();
  const entries = registry.entries;
  return (
    <section aria-labelledby="ai-panel-h">
      <h2 id="ai-panel-h">{t('automation.title')}</h2>
      <p className="muted">{t('automation.subtitle')}</p>
      <p><Link to="/impact">{t('automation.impactLink')} →</Link></p>
      {entries.length === 0 ? (
        <EmptyState title={t('automation.empty')} />
      ) : (
        <div className="matrix-wrap">
          <table className="matrix">
            <caption className="sr-only">{t('automation.matrixCaption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('automation.capability')}</th>
                {entries.map((e) => (
                  <th key={e.id} scope="col">
                    <Link to={`/projects/${e.id}`}>{loc(e.title)}</Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CAPABILITIES.map((c) => (
                <tr key={c}>
                  <th scope="row">{t(`automation.capabilities.${c}`)}</th>
                  {entries.map((e) =>
                    e.capabilities.includes(c) ? (
                      <td key={e.id} className="hit">
                        <Link
                          to={`/projects/${e.id}?section=solution`}
                          aria-label={t('automation.evidence', { project: loc(e.title), capability: t(`automation.capabilities.${c}`) })}
                        >
                          <span aria-hidden="true">●</span>
                        </Link>
                      </td>
                    ) : (
                      <td key={e.id} />
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
