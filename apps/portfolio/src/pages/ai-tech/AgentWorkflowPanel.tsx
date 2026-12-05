import { useI18n } from '@shared/i18n/I18nProvider';
import '../pages.css';

const STEPS = ['define', 'brainstorm', 'spec', 'plan', 'testFirst', 'build', 'review', 'security', 'approval', 'export'] as const;
const CASES = ['labelScan', 'historyScan', 'exportList'] as const;
const PARTS = ['problem', 'cause', 'fix', 'verification'] as const;

export function AgentWorkflowPanel() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="ai-panel-h">
      <h2 id="ai-panel-h">{t('agentWorkflow.title')}</h2>
      <p className="notice">{t('aiTech.assistNotice')}</p>
      <p className="muted">{t('agentWorkflow.intro')}</p>
      <h3 id="aw-steps">{t('agentWorkflow.stepsTitle')}</h3>
      <ol className="flow-list" aria-labelledby="aw-steps">
        {STEPS.map((s) => (
          <li key={s} className="panel">
            <strong>{t(`agentWorkflow.steps.${s}.name`)}</strong>
            <span className="flow-role">{t('agentWorkflow.human')}: {t(`agentWorkflow.steps.${s}.human`)}</span>
            <span className="flow-role">{t('agentWorkflow.ai')}: {t(`agentWorkflow.steps.${s}.ai`)}</span>
          </li>
        ))}
      </ol>
      <h3>{t('agentWorkflow.casesTitle')}</h3>
      <p className="muted">{t('agentWorkflow.casesNote')}</p>
      <div className="case-grid">
        {CASES.map((c) => (
          <article key={c} className="panel" aria-labelledby={`aw-case-${c}`}>
            <h4 id={`aw-case-${c}`}>{t(`agentWorkflow.cases.${c}.title`)}</h4>
            <dl className="case-steps">
              {PARTS.map((p) => (
                <div key={p}>
                  <dt>{t(`agentWorkflow.parts.${p}`)}</dt>
                  <dd>{t(`agentWorkflow.cases.${c}.${p}`)}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}
