import { Link } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import { registry } from '../../registry';
import '../pages.css';

const CHECKS = ['typecheck', 'unit', 'e2e', 'security', 'standalone'] as const;

export function QualityPanel() {
  const { t, loc } = useI18n();
  const tested = registry.entries.filter((e) => e.tests);
  return (
    <section aria-labelledby="ai-panel-h">
      <h2 id="ai-panel-h">{t('aiTech.quality.title')}</h2>
      <p className="muted">{t('aiTech.quality.intro')}</p>
      <ul>
        {CHECKS.map((c) => (
          <li key={c}>{t(`aiTech.quality.checks.${c}`)}</li>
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
    </section>
  );
}
