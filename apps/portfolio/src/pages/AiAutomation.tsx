import { Link } from 'react-router-dom';
import { RoiSimulator } from '@shared/components/RoiSimulator';
import { ROI_PRESETS } from '@shared/engine/roi-presets';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { CAPABILITIES } from '@shared/registry/constants';
import { registry } from '../registry';
import './pages.css';

export function AiAutomation() {
  const { t, loc } = useI18n();
  const entries = registry.entries;
  return (
    <section className="container page">
      <header className="page-head">
        <h1>{t('automation.title')}</h1>
        <p className="muted">{t('automation.subtitle')}</p>
      </header>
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
                          to={`/projects/${e.id}?section=ai-workflow`}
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
      <div className="spaced">
        <RoiSimulator
          presets={entries.filter((e) => e.type === 'live-demo' && ROI_PRESETS[e.id]).map((e) => ({ id: e.id, label: loc(e.title) }))}
        />
      </div>
    </section>
  );
}
