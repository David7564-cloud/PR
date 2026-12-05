import { useI18n } from '@shared/i18n/I18nProvider';
import { useDocumentTitle } from '@shared/lib/document-title';
import { profile } from '../profile';
import './pages.css';

export function About() {
  const { t, loc } = useI18n();
  useDocumentTitle(t('about.title'));
  return (
    <div className="container page">
      <header className="page-head">
        <h1>{t('about.title')}</h1>
        <p className="kicker">{loc(profile.identity.kicker)}</p>
      </header>
      <section className="panel" aria-labelledby="about-summary">
        <h2 id="about-summary">{profile.identity.nameEn}</h2>
        <p>{loc(profile.direction)}</p>
      </section>
      <section className="spaced" aria-labelledby="about-approach">
        <h2 id="about-approach">{t('about.approachTitle')}</h2>
        <ul>
          {profile.workPrinciples.map((p, i) => (
            <li key={i}>{loc(p)}</li>
          ))}
        </ul>
      </section>
      <section className="spaced" aria-labelledby="about-interests">
        <h2 id="about-interests">{t('about.interestsTitle')}</h2>
        <ul>
          {profile.interests.map((p, i) => (
            <li key={i}>{loc(p)}</li>
          ))}
        </ul>
      </section>
      <section className="spaced panel" aria-labelledby="about-contact">
        <h2 id="about-contact">{t('about.contactTitle')}</h2>
        <p>
          <a href={profile.contact.github} rel="noopener noreferrer" target="_blank">
            GitHub · {profile.contact.github.replace('https://', '')}
          </a>
        </p>
        <p className="muted">{t('about.resumeNote')}</p>
      </section>
      <p className="muted spaced">
        {t('about.version', { version: profile.version })} · {t('about.updated', { date: profile.updated })}
      </p>
    </div>
  );
}
