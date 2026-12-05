import { Link } from 'react-router-dom';
import { OutcomeCards } from '@shared/components/OutcomeCards';
import { RoiSimulator } from '@shared/components/RoiSimulator';
import { ROI_PRESETS } from '@shared/engine/roi-presets';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useDocumentTitle } from '@shared/lib/document-title';
import { registry } from '../registry';
import { BeforeAfter, Benefits, EvidenceClasses, EvidenceTally, Limitations, Methodology, MetricsTable } from './impact/ImpactSections';
import './pages.css';

export function Impact() {
  const { t, loc } = useI18n();
  useDocumentTitle(t('impact.title'));
  const entries = registry.entries;
  const withStatus = entries.filter((e) => e.status);
  const simulationCount = Object.keys(ROI_PRESETS).length;
  return (
    <div className="container page">
      <header className="page-head">
        <h1>{t('impact.title')}</h1>
        <p className="muted">{t('impact.subtitle')}</p>
      </header>
      <section aria-labelledby="impact-summary">
        <h2 id="impact-summary">{t('impact.summaryTitle')}</h2>
        <OutcomeCards showTitle={false} />
        <p className="panel">{t('impact.notMeasured')}</p>
        <EvidenceTally simulationCount={simulationCount} />
      </section>
      <BeforeAfter />
      <MetricsTable />
      <section aria-labelledby="impact-evidence" className="spaced">
        <h3 id="impact-evidence">{t('impact.statusTitle')}</h3>
        <div className="matrix-wrap">
          <table className="matrix">
            <caption>{t('impact.tableCaption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('aiTech.quality.colProject')}</th>
                <th scope="col">{t('status.labels.impl')}</th>
                <th scope="col">{t('status.labels.usage')}</th>
                <th scope="col">{t('status.labels.evidence')}</th>
              </tr>
            </thead>
            <tbody>
              {withStatus.map((e) => (
                <tr key={e.id}>
                  <th scope="row">
                    <Link to={`/projects/${e.id}?section=impact`}>{loc(e.title)}</Link>
                  </th>
                  <td>{t(`status.impl.${e.status!.implementationStatus}`)}</td>
                  <td>{t(`status.usage.${e.status!.productionUsageStatus}`)}</td>
                  <td>{t(`status.evidence.${e.status!.evidenceType}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          <Link to="/ai-technology/quality">{t('impact.qualityLink')} →</Link>
        </p>
      </section>
      <EvidenceClasses simulationCount={simulationCount} />
      <div className="spaced">
        <RoiSimulator presets={entries.filter((e) => e.type === 'live-demo' && ROI_PRESETS[e.id]).map((e) => ({ id: e.id, label: loc(e.title) }))} />
      </div>
      <Methodology />
      <Benefits />
      <Limitations />
    </div>
  );
}
