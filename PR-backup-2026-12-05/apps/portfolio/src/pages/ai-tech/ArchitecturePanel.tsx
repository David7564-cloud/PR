import { useI18n } from '@shared/i18n/I18nProvider';
import '../pages.css';

const LAYERS = ['ui', 'registry', 'mockApi', 'engine', 'data', 'storage', 'security'] as const;

export function ArchitecturePanel() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="ai-panel-h">
      <h2 id="ai-panel-h">{t('architecture.title')}</h2>
      <p className="muted">{t('architecture.subtitle')}</p>
      <ol className="layer-list">
        {LAYERS.map((l) => (
          <li key={l} className="panel">
            {t(`architecture.layers.${l}`)}
          </li>
        ))}
      </ol>
      <p className="muted">{t('architecture.note')}</p>
    </section>
  );
}
