import { Link } from 'react-router-dom';
import { RoiSimulator } from '@shared/components/RoiSimulator';
import { ROI_PRESETS } from '@shared/engine/roi-presets';
import { useI18n } from '@shared/i18n/I18nProvider';
import { evidenceCounts, lastVerifiedAt } from '@shared/registry/status';
import { registry } from '../registry';
import './pages.css';

export function Impact() {
  const { t, loc } = useI18n();
  const entries = registry.entries;
  const withStatus = entries.filter((e) => e.status);
  return (
    <div className="container page">
      <header className="page-head">
        <h1>{t('impact.title')}</h1>
        <p className="muted">{t('impact.subtitle')}</p>
      </header>
      <section aria-labelledby="impact-summary">
        <h2 id="impact-summary">{t('impact.summaryTitle')}</h2>
        <p className="panel">{t('impact.notMeasured')}</p>
        <ul className="evidence-counts">
          {evidenceCounts(entries).map((c) => (
            <li key={c.type}>
              {t(`status.evidence.${c.type}`)} <b>{c.count}</b>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="impact-evidence" className="spaced">
        <h2 id="impact-evidence">{t('impact.evidenceTitle')}</h2>
        <div className="matrix-wrap">
          <table className="matrix">
            <caption className="sr-only">{t('impact.tableCaption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('aiTech.quality.colProject')}</th>
                <th scope="col">{t('status.labels.impl')}</th>
                <th scope="col">{t('status.labels.ai')}</th>
                <th scope="col">{t('status.labels.usage')}</th>
                <th scope="col">{t('status.labels.evidence')}</th>
                <th scope="col">{t('status.labels.verified')}</th>
              </tr>
            </thead>
            <tbody>
              {withStatus.map((e) => (
                <tr key={e.id}>
                  <th scope="row">
                    <Link to={`/projects/${e.id}?section=impact`}>{loc(e.title)}</Link>
                  </th>
                  <td>{t(`status.impl.${e.status!.implementationStatus}`)}</td>
                  <td>{t(`status.ai.${e.status!.aiIntegrationMode}`)}</td>
                  <td>{t(`status.usage.${e.status!.productionUsageStatus}`)}</td>
                  <td>{t(`status.evidence.${e.status!.evidenceType}`)}</td>
                  <td>{lastVerifiedAt(e) ?? t('status.labels.none')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="spaced">
        <RoiSimulator presets={entries.filter((e) => e.type === 'live-demo' && ROI_PRESETS[e.id]).map((e) => ({ id: e.id, label: loc(e.title) }))} />
      </div>
    </div>
  );
}
