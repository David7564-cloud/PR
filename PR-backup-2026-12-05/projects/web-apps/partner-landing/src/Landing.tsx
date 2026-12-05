import { useId } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { LANDING_CONTENT, LANDING_LANGS, type LandingLang } from '../content';
import { ApplyForm, type ApplyValues } from './ApplyForm';

export interface LandingProps {
  lang: LandingLang;
  onLangChange: (lang: LandingLang) => void;
  onSubmit: (values: ApplyValues) => Promise<string>;
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * 가상 채널 파트너 프로그램 랜딩(히어로·혜택·사례·FAQ·신청 폼). 랜딩 본문은 `<article lang>` 으로,
 * 언어 버튼은 각자의 `lang` 으로 언어를 밝힌다. 랜딩 4개 언어 문구는 content.ts(사이트 사전은 ko/en 만).
 */
export function Landing({ lang, onLangChange, onSubmit }: LandingProps) {
  const { t } = useI18n();
  const ids = useId();
  const c = LANDING_CONTENT[lang];
  const toForm = () => {
    const form = document.getElementById('pl-apply');
    form?.scrollIntoView?.({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    form?.querySelector<HTMLInputElement>('input[name=company]')?.focus({ preventScroll: true });
  };
  return (
    <div className="pl-landing-wrap">
      <div className="pl-lang" role="group" aria-label={t('partnerLanding.landingLangLabel')}>
        {LANDING_LANGS.map((l) => (
          <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => onLangChange(l)}>
            {LANDING_CONTENT[l].langName}
          </button>
        ))}
      </div>
      <article className="pl-landing" lang={lang} data-testid="pl-landing">
        <p className="pl-notice" role="note">
          {c.notice}
        </p>
        <header className="pl-hero">
          <p className="pl-eyebrow">{c.hero.eyebrow}</p>
          <h3>{c.hero.title}</h3>
          <p>{c.hero.body}</p>
          <button type="button" className="btn" onClick={toForm}>
            {c.hero.cta}
          </button>
        </header>
        <section aria-labelledby={`${ids}-benefits`}>
          <h4 id={`${ids}-benefits`}>{c.benefitsTitle}</h4>
          <ul className="pl-grid">
            {c.benefits.map((b) => (
              <li key={b.title} className="panel pl-tile">
                <h5>{b.title}</h5>
                <p>{b.body}</p>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby={`${ids}-cases`}>
          <h4 id={`${ids}-cases`}>{c.casesTitle}</h4>
          <ul className="pl-grid pl-grid-2">
            {c.cases.map((k) => (
              <li key={k.partner} className="panel pl-tile">
                <p className="pl-case-label">
                  {c.caseLabel} · {k.partner}
                </p>
                <h5>{k.title}</h5>
                <p>{k.body}</p>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby={`${ids}-faq`}>
          <h4 id={`${ids}-faq`}>{c.faqTitle}</h4>
          {c.faq.map((f) => (
            <details key={f.q} className="pl-faq">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </section>
        <ApplyForm c={c.form} onSubmit={onSubmit} />
      </article>
    </div>
  );
}
