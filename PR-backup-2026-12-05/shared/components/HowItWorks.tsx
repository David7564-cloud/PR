import { useI18n } from '@shared/i18n/I18nProvider';
import type { Manifest } from '@shared/registry/schema';
import { WorkflowDiagram } from './WorkflowDiagram';

/** 데모 안의 "How it works" 패널. manifest 의 workflow 를 그대로 그린다. */
export function HowItWorks({ workflow, defaultOpen = false }: { workflow: Manifest['workflow']; defaultOpen?: boolean }) {
  const { t } = useI18n();
  return (
    <details className="how-it-works panel" open={defaultOpen}>
      <summary>{t('demoKit.howItWorks')}</summary>
      <WorkflowDiagram workflow={workflow} />
    </details>
  );
}
