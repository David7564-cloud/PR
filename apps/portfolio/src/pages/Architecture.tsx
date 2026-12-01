import { useI18n } from '@shared/i18n/I18nProvider';
import './pages.css';

const LAYERS = ['ui', 'registry', 'mockApi', 'engine', 'data', 'storage', 'security'] as const;

export function Architecture() {
  const { t } = useI18n();
  return (
    <section className="container page">
      <header className="page-head">
        <h1>{t('architecture.title')}</h1>
        <p className="muted">{t('architecture.subtitle')}</p>
      </header>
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
