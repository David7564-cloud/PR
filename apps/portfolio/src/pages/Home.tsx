import { Link } from 'react-router-dom';
import { CompetencyCard } from '@shared/components/CompetencyCard';
import { ProjectCard } from '@shared/components/ProjectCard';
import { careerSpan, formatYm } from '@shared/content/period';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useDocumentTitle } from '@shared/lib/document-title';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { profile } from '../profile';
import { registry } from '../registry';
import { OutcomeCards } from '@shared/components/OutcomeCards';
import { PortfolioPdfLink } from '@shared/components/PortfolioPdfLink';
import './pages.css';

export function Home() {
  const { t, loc } = useI18n();
  useDocumentTitle();
  const span = careerSpan(profile.careers.map((c) => c.start), profile.updated);
  const featured = profile.featured
    .map((id) => registry.entries.find((e) => e.id === id))
    .filter((e): e is RegistryEntry => e !== undefined);
  const scrollToFeatured = () => {
    document.getElementById('featured')?.scrollIntoView({ block: 'start' });
    document.getElementById('home-featured')?.focus({ preventScroll: true });
  };
  return (
    <div className="container">
      <section className="hero home-hero">
        <div>
          <div className="kicker">{loc(profile.identity.kicker)}</div>
          <h1>{loc(profile.identity.headline)}</h1>
          <p><span data-public-career-field="summary">{loc(profile.identity.summary)}</span></p>
          <div className="hero-actions">
            <button type="button" className="btn" onClick={scrollToFeatured}>
              {t('home.ctaProjects')}
            </button>
            <Link className="btn btn-ghost" to="/career">
              {t('home.ctaCareer')}
            </Link>
            <PortfolioPdfLink />
          </div>
        </div>
        <aside className="panel career-summary" data-testid="career-summary" aria-labelledby="career-summary-h">
          <h2 id="career-summary-h" className="label">{t('home.careerSummary')}</h2>
          <p className="muted">{t('career.span', { years: span.years, months: span.months, asOf: formatYm(profile.updated.slice(0, 7)) })}</p>
          <ol>
            {profile.careers.map((c) => (
              <li key={c.id}>
                <span className="period">
                  {formatYm(c.start)} ~ {c.end ? formatYm(c.end) : t('career.present')}
                </span>
                <b><span data-public-career-field={`title:${c.id}`}>{loc(c.title)}</span></b> <span className="muted">{loc(c.headline)}</span>
              </li>
            ))}
          </ol>
        </aside>
      </section>

      <OutcomeCards compact />
      <section aria-labelledby="home-comp" className="spaced">
        <h2 id="home-comp">{t('home.competencies')}</h2>
        <ul className="competency-grid">
          {profile.competencies.map((c) => (
            <CompetencyCard key={c.id} entry={c} />
          ))}
        </ul>
      </section>

      <section id="featured" aria-labelledby="home-featured" className="spaced" data-testid="featured">
        <h2 id="home-featured" tabIndex={-1}>{t('home.featured')}</h2>
        <div className="grid-cards">
          {featured.map((e) => (
            <ProjectCard key={e.id} entry={e} />
          ))}
        </div>
        <p>
          <Link to="/projects">{t('home.allProjects')} →</Link>
        </p>
      </section>

      <section aria-labelledby="home-impact" className="spaced">
        <h2 id="home-impact">{t('home.impactTitle')}</h2>
        <p className="muted">{t('home.impactNote')}</p>
        <Link to="/impact">{t('home.impactLink')} →</Link>
      </section>

      <section aria-labelledby="home-ai" className="spaced">
        <h2 id="home-ai">{t('home.aiTitle')}</h2>
        <ol>
          {profile.aiPrinciples.map((p, i) => (
            <li key={i}>{loc(p)}</li>
          ))}
        </ol>
        <Link to="/ai-technology">{t('home.aiLink')} →</Link>
      </section>

      <section aria-labelledby="home-contact" className="spaced panel">
        <h2 id="home-contact">{t('home.contactTitle')}</h2>
        <p>{t('home.contactText')}</p>
        <p>
          <a href={profile.contact.github} rel="noopener noreferrer" target="_blank">
            GitHub
          </a>{' '}
          · <Link to="/about">{t('home.contactLink')}</Link>
        </p>
      </section>
    </div>
  );
}
