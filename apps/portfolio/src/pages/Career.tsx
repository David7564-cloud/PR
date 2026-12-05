import { Link } from 'react-router-dom';
import type { Career as CareerItem } from '@shared/content/schema';
import { careerSpan, formatYm } from '@shared/content/period';
import { useI18n } from '@shared/i18n/I18nProvider';
import { profile } from '../profile';
import { registry } from '../registry';
import './pages.css';

type SectionKey = 'summary' | 'timeline' | 'business' | 'ax' | 'collaboration' | 'related';

function SectionHeading({ k, t }: { k: SectionKey; t: (key: string) => string }) {
  return <h2 id={`career-${k}`}>{t(`career.sections.${k}`)}</h2>;
}

export function Career() {
  const { t, loc } = useI18n();
  const span = careerSpan(profile.careers.map((c) => c.start), profile.updated);
  const find = (id: string) => registry.entries.find((e) => e.id === id);
  const period = (c: CareerItem) => `${formatYm(c.start)} ~ ${c.end ? formatYm(c.end) : t('career.present')}`;
  const experience = (kind: CareerItem['kind']) =>
    profile.careers
      .filter((c) => c.kind === kind)
      .map((c) => (
        <div key={c.id} className="career-block">
          <h3>
            <span data-public-career-field={`title:${c.id}`}>{loc(c.title)}</span> <span className="muted">{period(c)}</span>
          </h3>
          <ul>
            {c.items.map((x, i) => (
              <li key={i}>{loc(x)}</li>
            ))}
          </ul>
        </div>
      ));

  return (
    <div className="container page career">
      <header className="page-head">
        <h1>{t('career.title')}</h1>
        <p className="muted">{t('career.selfReported')}</p>
      </header>

      <section aria-labelledby="career-summary">
        <SectionHeading k="summary" t={t} />
        <p><span data-public-career-field="summary">{loc(profile.identity.summary)}</span></p>
        <p className="muted">{t('career.span', { years: span.years, months: span.months, asOf: formatYm(profile.updated.slice(0, 7)) })}</p>
      </section>

      <section aria-labelledby="career-timeline">
        <SectionHeading k="timeline" t={t} />
        <ol className="career-timeline" data-testid="career-timeline">
          {profile.careers.map((c) => (
            <li key={c.id}>
              <span className="period">{period(c)}</span>
              <b><span data-public-career-field={`title:${c.id}`}>{loc(c.title)}</span></b>
              <span className="muted">{loc(c.headline)}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="career-business">
        <SectionHeading k="business" t={t} />
        {experience('business')}
      </section>

      <section aria-labelledby="career-ax">
        <SectionHeading k="ax" t={t} />
        {experience('ax')}
      </section>

      <section aria-labelledby="career-collaboration">
        <SectionHeading k="collaboration" t={t} />
        <ul>
          {profile.collaboration.map((x, i) => (
            <li key={i}>{loc(x)}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="career-related">
        <SectionHeading k="related" t={t} />
        <p className="panel">{t('career.rebuildNotice')}</p>
        {profile.careers.map((c) => (
          <div key={c.id} className="career-block">
            <h3><span data-public-career-field={`related:${c.id}`}>{t('career.relatedFor', { career: loc(c.title) })}</span></h3>
            <ul className="badges">
              {c.relatedProjects.map((id) => {
                const e = find(id);
                return e ? (
                  <li key={id}>
                    <Link className="badge" to={`/projects/${id}`}>
                      {loc(e.title)}
                    </Link>
                  </li>
                ) : null;
              })}
            </ul>
          </div>
        ))}
      </section>

      <p className="spaced"><Link to="/about">{t('career.directionLink')} →</Link></p>
    </div>
  );
}
