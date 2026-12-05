import { Navigate, useParams } from 'react-router-dom';
import { Breadcrumbs } from '@shared/components/Breadcrumbs';
import { SubTabs } from '@shared/components/SubTabs';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useDocumentTitle } from '@shared/lib/document-title';
import { AgentWorkflowPanel } from './ai-tech/AgentWorkflowPanel';
import { ArchitecturePanel } from './ai-tech/ArchitecturePanel';
import { AutomationPanel } from './ai-tech/AutomationPanel';
import { GovernancePanel } from './ai-tech/GovernancePanel';
import { QualityPanel } from './ai-tech/QualityPanel';
import { SkillsPanel } from './ai-tech/SkillsPanel';
import './pages.css';

export const AI_TECH_TABS = ['automation', 'agent-workflow', 'skills', 'architecture', 'quality', 'governance'] as const;
type Tab = (typeof AI_TECH_TABS)[number];
const PANELS: Record<Tab, () => JSX.Element> = {
  automation: AutomationPanel,
  'agent-workflow': AgentWorkflowPanel,
  skills: SkillsPanel,
  architecture: ArchitecturePanel,
  quality: QualityPanel,
  governance: GovernancePanel,
};

export function AiTechnology() {
  const { t } = useI18n();
  const { tab } = useParams();
  const valid = (AI_TECH_TABS as readonly string[]).includes(tab ?? '');
  useDocumentTitle(valid ? `${t(`aiTech.tabs.${tab}`)} · ${t('aiTech.title')}` : t('aiTech.title'));
  if (!valid) return <Navigate to={`/ai-technology/${AI_TECH_TABS[0]}`} replace />;
  const current = tab as Tab;
  const Panel = PANELS[current];
  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: t('aiTech.title'), to: '/ai-technology' }, { label: t(`aiTech.tabs.${current}`) }]} />
      <header className="page-head">
        <h1>{t('aiTech.title')}</h1>
        <p className="muted">{t('aiTech.subtitle')}</p>
      </header>
      <SubTabs
        label={t('aiTech.tabsLabel')}
        panelId="ai-tech-panel"
        current={current}
        items={AI_TECH_TABS.map((id) => ({ id, label: t(`aiTech.tabs.${id}`), to: `/ai-technology/${id}` }))}
      />
      <div role="tabpanel" id="ai-tech-panel" aria-labelledby={`tab-${current}`} tabIndex={0}>
        <Panel />
      </div>
    </div>
  );
}
