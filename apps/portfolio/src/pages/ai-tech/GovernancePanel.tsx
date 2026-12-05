import { useI18n } from '@shared/i18n/I18nProvider';
import { registry } from '../../registry';
import { gateTally } from './gates';
import '../pages.css';

const SAFEGUARDS = ['synthetic', 'network', 'mockAi', 'scanner', 'exemption', 'gates', 'squash', 'approval'] as const;
const PRINCIPLES = ['pii', 'internalInfo', 'noBypass', 'general'] as const;

export function GovernancePanel() {
  const { t } = useI18n();
  const tally = gateTally(registry.entries);
  return (
    <section aria-labelledby="ai-panel-h">
      <h2 id="ai-panel-h">{t('governance.title')}</h2>
      <p className="muted">{t('governance.intro')}</p>
      <h3 id="gov-safe">{t('governance.safeguardsTitle')}</h3>
      <ul aria-labelledby="gov-safe">
        {SAFEGUARDS.map((s) => (
          <li key={s}>{t(`governance.safeguards.${s}`)}</li>
        ))}
      </ul>
      <h3>{t('governance.gatesTitle')}</h3>
      <div className="matrix-wrap">
        <table className="matrix">
          <caption>{t('governance.gatesCaption', { total: tally.total })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('governance.colGate')}</th>
              <th scope="col">{t('governance.colPassed')}</th>
            </tr>
          </thead>
          <tbody>
            {tally.byGate.map((g) => (
              <tr key={g.key}>
                <th scope="row">{t(`governance.gates.${g.key}`)}</th>
                <td>{t('governance.passed', { passed: g.passed, total: tally.total })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">{t('governance.gatesNote')}</p>
      <h3 id="gov-ai">{t('governance.principlesTitle')}</h3>
      <ul aria-labelledby="gov-ai">
        {PRINCIPLES.map((p) => (
          <li key={p}>{t(`governance.principles.${p}`)}</li>
        ))}
      </ul>
    </section>
  );
}
