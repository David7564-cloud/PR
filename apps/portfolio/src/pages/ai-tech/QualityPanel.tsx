import { Link } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import { registry } from '../../registry';
import '../pages.css';

const CHECKS = ['typecheck', 'unit', 'e2e', 'security', 'standalone'] as const;
const METHODS = ['tdd', 'e2e', 'precommit', 'standalone', 'review'] as const;

export function QualityPanel() {
  const { t, loc } = useI18n();
  const tested = registry.entries.filter((e) => e.tests);
  return (
    <section aria-labelledby="ai-panel-h">
      <h2 id="ai-panel-h">{t('aiTech.quality.title')}</h2>
      <p className="muted">{t('aiTech.quality.intro')}</p>
      <h3>{t('aiTech.quality.checksTitle')}</h3>
      <ul>
        {CHECKS.map((c) => (
          <li key={c}>{t(`aiTech.quality.checks.${c}`)}</li>
        ))}
      </ul>
      <h3 id="qa-methods">{t('aiTech.quality.methodsTitle')}</h3>
      <ul aria-labelledby="qa-methods">
        {METHODS.map((m) => (
          <li key={m}>{t(`aiTech.quality.methods.${m}`)}</li>
        ))}
      </ul>
      <div className="matrix-wrap">
        <table className="matrix">
          <caption>{t('aiTech.quality.tableCaption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('aiTech.quality.colProject')}</th>
              <th scope="col">{t('aiTech.quality.colUnit')}</th>
              <th scope="col">{t('aiTech.quality.colE2e')}</th>
              <th scope="col">{t('aiTech.quality.colUpdated')}</th>
            </tr>
          </thead>
          <tbody>
            {tested.map((e) => (
              <tr key={e.id}>
                <th scope="row">
                  <Link to={`/projects/${e.id}?section=quality`}>{loc(e.title)}</Link>
                </th>
                <td>{e.tests!.unit}</td>
                <td>{e.tests!.e2e}</td>
                <td>{e.tests!.updated}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">{t('aiTech.quality.note')}</p>
      <p>{t('aiTech.quality.notOutcome')}</p>
    </section>
  );
}
