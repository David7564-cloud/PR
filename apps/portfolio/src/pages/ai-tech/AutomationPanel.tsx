import { Link } from 'react-router-dom';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { registry } from '../../registry';
import { aiUsageRows, usedCapabilities } from './ai-usage';
import '../pages.css';

export function AutomationPanel() {
  const { t, loc } = useI18n();
  const entries = registry.entries;
  const rows = aiUsageRows(entries);
  const caps = usedCapabilities(entries);
  return (
    <section aria-labelledby="ai-panel-h">
      <h2 id="ai-panel-h">{t('automation.title')}</h2>
      <p className="muted">{t('automation.subtitle')}</p>
      <p><Link to="/impact">{t('automation.impactLink')} →</Link></p>
      {entries.length === 0 ? (
        <EmptyState title={t('automation.empty')} />
      ) : (
        <>
          <h3>{t('automation.usage.title')}</h3>
          <p className="muted">{t('automation.usage.note')}</p>
          <div className="matrix-wrap">
            <table className="matrix">
              <caption className="sr-only">{t('automation.usage.caption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('automation.usage.colProject')}</th>
                  <th scope="col">{t('automation.usage.colAssisted')}</th>
                  <th scope="col">{t('automation.usage.colOriginal')}</th>
                  <th scope="col">{t('automation.usage.colMock')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row"><Link to={`/projects/${r.id}`}>{loc(r.title)}</Link></th>
                    <td>{t('automation.usage.yes')}</td>
                    <td>{r.original.length > 0 ? r.original.map((o) => loc(o)).join(' · ') : t('automation.usage.none')}</td>
                    <td>{r.mock ? t(`automation.usage.mock.${r.mock}`) : t('automation.usage.none')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>{t('automation.matrixTitle')}</h3>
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
                {caps.map((c) => (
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
        </>
      )}
    </section>
  );
}
