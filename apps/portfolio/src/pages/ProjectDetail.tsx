import { useEffect, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArchitectureGraph } from '@shared/components/ArchitectureGraph';
import { CategoryTag, KindBadge } from '@shared/components/Badge';
import { NotFoundView } from '@shared/components/StatusViews';
import { WorkflowDiagram } from '@shared/components/WorkflowDiagram';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { Localized } from '@shared/registry/schema';
import { findEntry } from '../registry';
import './pages.css';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="detail-section" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}

export function ProjectDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { t, loc } = useI18n();
  const entry = findEntry(id);
  const target = params.get('section');
  useEffect(() => {
    if (target) document.getElementById(target)?.scrollIntoView({ block: 'start' });
  }, [target, id]);
  if (!entry) return <NotFoundView />;

  const s = (k: string) => t(`detail.sections.${k}`);
  const list = (items: Localized[]) =>
    items.length ? (
      <ul>
        {items.map((x, i) => (
          <li key={i}>{loc(x)}</li>
        ))}
      </ul>
    ) : (
      <p className="muted">{t('detail.empty')}</p>
    );

  return (
    <article className="container page">
      <Link to="/projects" className="muted">
        ← {t('common.back')}
      </Link>
      <header className="page-head">
        <CategoryTag category={entry.category} />
        <h1>{loc(entry.title)}</h1>
        <p className="muted">{t(`type.${entry.type}`)}</p>
      </header>

      <Section id="overview" title={s('overview')}>
        <p>{loc(entry.summary)}</p>
      </Section>
      <Section id="problem" title={s('problem')}>
        <p>{loc(entry.problem)}</p>
      </Section>
      <Section id="solution" title={s('solution')}>
        <p>{loc(entry.solution)}</p>
      </Section>
      <Section id="features" title={s('features')}>
        <ul>
          {entry.features.map((f) => (
            <li key={f.id}>
              {loc(f.label)} {entry.type === 'live-demo' && <KindBadge kind={f.kind} />}
            </li>
          ))}
        </ul>
      </Section>
      <Section id="architecture" title={s('architecture')}>
        {entry.architecture ? <ArchitectureGraph graph={entry.architecture} /> : <p className="muted">{t('detail.empty')}</p>}
        <p className="muted">{t('detail.architectureHint')}</p>
      </Section>
      <Section id="ai-workflow" title={s('aiWorkflow')}>
        <WorkflowDiagram workflow={entry.workflow} />
        {entry.aiUsage.length ? (
          <ul>
            {entry.aiUsage.map((a, i) => (
              <li key={i}>
                <span className="badge">{t(`detail.aiOrigin.${a.origin}`)}</span> {loc(a.text)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t('detail.noAi')}</p>
        )}
      </Section>
      <Section id="stack" title={s('stack')}>
        <ul className="stack-list">
          {entry.stack.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </Section>
      <Section id="demo" title={s('demo')}>
        {entry.route ? (
          <Link className="btn" to={entry.route}>
            {t('detail.openDemo')} →
          </Link>
        ) : (
          <p className="muted">{t('detail.noDemo')}</p>
        )}
      </Section>
      <Section id="tests" title={s('tests')}>
        <p>{entry.tests ? t('detail.testsSummary', entry.tests) : entry.type === 'case-study' ? t('detail.testsCase') : t('detail.testsPending')}</p>
      </Section>
      <Section id="contribution" title={s('contribution')}>
        <h3>{t('detail.contribution.me')}</h3>
        {list(entry.contribution.me)}
        <h3>{t('detail.contribution.ai')}</h3>
        {list(entry.contribution.ai)}
        <h3>{t('detail.contribution.added')}</h3>
        {list(entry.contribution.addedForPortfolio)}
      </Section>
      <Section id="lessons" title={s('lessons')}>
        {list(entry.lessons)}
      </Section>
    </article>
  );
}
