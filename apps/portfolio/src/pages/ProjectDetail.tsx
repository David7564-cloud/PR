import { useCallback, useEffect, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArchitectureGraph } from '@shared/components/ArchitectureGraph';
import { CategoryTag, KindBadge } from '@shared/components/Badge';
import { Breadcrumbs } from '@shared/components/Breadcrumbs';
import { SectionToc } from '@shared/components/SectionToc';
import { StatusBadges } from '@shared/components/StatusBadges';
import { NotFoundView } from '@shared/components/StatusViews';
import { WorkflowDiagram } from '@shared/components/WorkflowDiagram';
import { useI18n } from '@shared/i18n/I18nProvider';
import { CONTRIBUTION_KEYS } from '@shared/registry/constants';
import type { Localized } from '@shared/registry/schema';
import { lastVerifiedAt } from '@shared/registry/status';
import { findEntry } from '../registry';
import { ProjectOutcome } from '@shared/components/OutcomeCards';
import './pages.css';

const SECTIONS = [
  ['summary', 'summary'], ['context', 'context'], ['problem', 'problem'], ['contribution', 'contribution'],
  ['decisions', 'decisions'], ['solution', 'solution'], ['before-after', 'beforeAfter'], ['features', 'features'],
  ['demo', 'demo'], ['architecture', 'architecture'], ['impact', 'impact'], ['quality', 'quality'],
  ['limitations', 'limitations'], ['lessons', 'lessons'], ['future', 'future'],
] as const;
type SectionId = (typeof SECTIONS)[number][0];
/** 예전 링크의 section 값 호환. */
const LEGACY: Record<string, SectionId> = { overview: 'summary', 'ai-workflow': 'solution', tests: 'quality', stack: 'architecture' };

function Section({ id, title, children }: { id: SectionId; title: string; children: ReactNode }) {
  return (
    <section id={id} className="detail-section" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function ProjectDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { t, loc } = useI18n();
  const entry = findEntry(id);
  const raw = params.get('section');
  const target = raw ? (LEGACY[raw] ?? raw) : null;
  const scrollTo = useCallback((sid: string) => {
    document.getElementById(sid)?.scrollIntoView({ block: 'start' });
    document.getElementById(`${sid}-h`)?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (target) scrollTo(target);
  }, [target, id, scrollTo]);
  if (!entry) return <NotFoundView />;

  const s = (k: string) => t(`detail.sections.${k}`);
  const empty = <p className="muted">{t('detail.empty')}</p>;
  const list = (items: readonly Localized[] | undefined) =>
    items && items.length ? (
      <ul>
        {items.map((x, i) => (
          <li key={i}>{loc(x)}</li>
        ))}
      </ul>
    ) : (
      empty
    );
  const { status, story } = entry;
  const role = entry.contribution.problem[0] ?? entry.contribution.design[0];
  const filled = CONTRIBUTION_KEYS.filter((k) => entry.contribution[k].length > 0);

  return (
    <article className="container page">
      <Breadcrumbs items={[{ label: t('nav.projects'), to: '/projects' }, { label: loc(entry.title) }]} />
      <header className="page-head">
        <CategoryTag category={entry.category} />
        <h1>{loc(entry.title)}</h1>
        <p className="muted">{t(`type.${entry.type}`)}</p>
        <StatusBadges status={status} />
        {entry.route && (
          <p>
            <Link className="btn" to={entry.route}>
              {t('detail.openDemo')} →
            </Link>
          </p>
        )}
      </header>

      <div className="detail-layout">
        <SectionToc
          label={t('detail.toc')}
          items={SECTIONS.map(([sid, key]) => ({ id: sid, label: s(key) }))}
          onSelect={(sid) => {
            setParams({ section: sid }, { replace: true });
            scrollTo(sid);
          }}
        />
        <div className="detail-body">
          <Section id="summary" title={s('summary')}>
            <p>{loc(entry.summary)}</p>
            {role && (
              <p>
                <b>{t('detail.roleSummary')}</b> {loc(role)}
              </p>
            )}
            {status ? (
              <dl className="status-list">
                <dt>{t('status.labels.impl')}</dt>
                <dd>{t(`status.impl.${status.implementationStatus}`)}</dd>
                <dt>{t('status.labels.demo')}</dt>
                <dd>{t(`status.demo.${status.demoMode}`)}</dd>
                <dt>{t('status.labels.ai')}</dt>
                <dd>{t(`status.ai.${status.aiIntegrationMode}`)}</dd>
                <dt>{t('status.labels.usage')}</dt>
                <dd>{t(`status.usage.${status.productionUsageStatus}`)}</dd>
                <dt>{t('status.labels.evidence')}</dt>
                <dd>{t(`status.evidence.${status.evidenceType}`)}</dd>
                <dt>{t('status.labels.reference')}</dt>
                <dd>
                  <code>{status.evidenceReference}</code>
                </dd>
                <dt>{t('status.labels.verified')}</dt>
                <dd>{lastVerifiedAt(entry) ?? t('status.labels.none')}</dd>
              </dl>
            ) : (
              empty
            )}
          </Section>
          <Section id="context" title={s('context')}>
            {story ? <p>{loc(story.context)}</p> : empty}
          </Section>
          <Section id="problem" title={s('problem')}>
            <p>{loc(entry.problem)}</p>
          </Section>
          <Section id="contribution" title={s('contribution')}>
            {filled.length
              ? filled.map((k) => (
                  <div key={k}>
                    <h3>{t(`detail.contribution.${k}`)}</h3>
                    {list(entry.contribution[k])}
                  </div>
                ))
              : empty}
            <p className="muted" data-testid="rebuild-note">
              {t('detail.rebuildNote')}
            </p>
          </Section>
          <Section id="decisions" title={s('decisions')}>
            {story ? (
              <ol>
                {story.decisions.map((d, i) => (
                  <li key={i}>
                    <b>{loc(d.decision)}</b>
                    <p>
                      {t('detail.decision.why')}: {loc(d.why)}
                    </p>
                    {d.alternatives && (
                      <p className="muted">
                        {t('detail.decision.alternatives')}: {loc(d.alternatives)}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              empty
            )}
          </Section>
          <Section id="solution" title={s('solution')}>
            <p>{loc(entry.solution)}</p>
            <WorkflowDiagram workflow={entry.workflow} />
            <h3>{t('detail.aiUsageTitle')}</h3>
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
          <Section id="before-after" title={s('beforeAfter')}>
            {story ? (
              <dl className="status-list">
                <dt>{t('detail.before')}</dt>
                <dd>{loc(story.beforeAfter.before)}</dd>
                <dt>{t('detail.after')}</dt>
                <dd>{loc(story.beforeAfter.after)}</dd>
              </dl>
            ) : (
              empty
            )}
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
          <Section id="demo" title={s('demo')}>
            {entry.route ? (
              <Link className="btn" to={entry.route}>
                {t('detail.openDemo')} →
              </Link>
            ) : (
              <p className="muted">{t('detail.noDemo')}</p>
            )}
          </Section>
          <Section id="architecture" title={s('architecture')}>
            {entry.architecture ? <ArchitectureGraph graph={entry.architecture} /> : empty}
            <p className="muted">{t('detail.architectureHint')}</p>
            <ul className="stack-list">
              {entry.stack.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </Section>
          <Section id="impact" title={s('impact')}>
            <ProjectOutcome id={entry.id} />
            <p>{t('detail.impactNotMeasured')}</p>
            <Link to="/impact">{t('detail.impactLink')} →</Link>
          </Section>
          <Section id="quality" title={s('quality')}>
            <p>{entry.tests ? t('detail.testsSummary', entry.tests) : entry.type === 'case-study' ? t('detail.testsCase') : t('detail.testsPending')}</p>
            <p className="muted">{t('detail.qualityGate')}</p>
          </Section>
          <Section id="limitations" title={s('limitations')}>
            {list(status?.knownLimitations)}
          </Section>
          <Section id="lessons" title={s('lessons')}>
            {list(entry.lessons)}
          </Section>
          <Section id="future" title={s('future')}>
            {/* future 는 빈 배열일 수 있다(근거 없는 계획을 만들지 않음). 빈 배열이면 list 가 정리 중 문구를 보여 준다. */}
            {list(story?.future)}
          </Section>
        </div>
      </div>
    </article>
  );
}
