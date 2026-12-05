import { useI18n } from '@shared/i18n/I18nProvider';
import type { Manifest } from '@shared/registry/schema';

const STEPS = ['input', 'processing', 'agent', 'validation', 'output', 'feedback'] as const;

export function WorkflowDiagram({ workflow }: { workflow: Manifest['workflow'] }) {
  const { t, loc } = useI18n();
  return (
    <figure aria-label={t('workflow.title')} style={{ margin: 0 }}>
      <ol className="workflow">
        {STEPS.map((s) => (
          <li key={s}>
            <strong>{t(`workflow.${s}`)}</strong>
            <span>{loc(workflow[s])}</span>
          </li>
        ))}
      </ol>
      <figcaption className="workflow-feedback">
        ↺ {t('workflow.feedback')} → {t('workflow.input')}
      </figcaption>
    </figure>
  );
}
