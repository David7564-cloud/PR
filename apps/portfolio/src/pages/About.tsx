import { useI18n } from '@shared/i18n/I18nProvider';
import './pages.css';

export function About() {
  const { t } = useI18n();
  return (
    <section className="container page">
      <header className="page-head">
        <h1>{t('about.title')}</h1>
        <p className="kicker">{t('about.role')}</p>
      </header>
      <div className="panel roi">
        <h2>{t('about.name')}</h2>
        <p>{t('about.intro')}</p>
        <h3>{t('about.approachTitle')}</h3>
        <ul>
          <li>{t('about.approach1')}</li>
          <li>{t('about.approach2')}</li>
          <li>{t('about.approach3')}</li>
        </ul>
        <h3>{t('about.contactTitle')}</h3>
        <p className="muted">{t('about.contactPending')}</p>
      </div>
    </section>
  );
}
