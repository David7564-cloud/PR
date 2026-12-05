import type { ReactNode } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import {
  benefits, combinedFor, EVIDENCE_ORDER, evidenceTally, impact, isPair, metrics, reductionRate, percent, UNIT_KEY, type Metric,
} from '@shared/content/impact';
import type { Localized } from '@shared/registry/schema';
import { registry } from '../../registry';

function useText() {
  const { t, loc } = useI18n();
  const opt = (x: Localized | null) => (x ? loc(x) : t('impact.notProvided'));
  const project = (id: string | null) => (id === null ? t('impact.allProjects') : loc(registry.entries.find((e) => e.id === id)?.title ?? { ko: id, en: id }));
  const value = (m: Metric) => {
    if (isPair(m)) return `${m.before}${m.lowerBound ? '+' : ''} → ${m.after ?? t('impact.afterMissing')}`;
    return m.value == null ? t('impact.notProvided') : String(m.value);
  };
  return { t, loc, opt, project, value };
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-h`} className="spaced">
      <h2 id={`${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}

/** 근거 분류별 건수(0건 포함). 한 화면에 두 번 나오므로 testid 는 한 곳에만 붙인다. */
export function EvidenceTally({ simulationCount, testIds = true }: { simulationCount: number; testIds?: boolean }) {
  const { t } = useI18n();
  const tally = evidenceTally(simulationCount);
  return (
    <ul className="evidence-counts">
      {EVIDENCE_ORDER.map((e) => (
        <li key={e} data-testid={testIds ? `tally-${e}` : undefined}>
          {t(`impact.evidenceTypes.${e}`)} <b>{tally[e]}</b>
        </li>
      ))}
    </ul>
  );
}

export function BeforeAfter() {
  const { t, loc } = useText();
  const pairs = metrics.filter(isPair);
  const groups = impact.combineGroups.map((g) => ({ g, text: combinedFor(g.id) }));
  return (
    <Section id="impact-ba" title={t('impact.sections.beforeAfter')}>
      <ul className="ba-list">
        {pairs.map((m) => {
          const after = m.after;
          const unit = t(`impact.units.${UNIT_KEY[m.unit]}`);
          return (
            <li key={m.id} className="panel ba-row">
              <p className="outcome-label">{loc(m.name)}</p>
              <div className="ba-bar-row">
                <span className="ba-label">{t('impact.before')}</span>
                <span className="ba-bar" style={{ width: '100%' }} aria-hidden="true" />
                <span>{`${m.before}${m.lowerBound ? '+' : ''} ${unit}`}</span>
              </div>
              <div className="ba-bar-row">
                <span className="ba-label">{t('impact.after')}</span>
                {after == null ? (
                  <span className="muted">{t('impact.afterMissing')}</span>
                ) : (
                  <>
                    <span className="ba-bar after" style={{ width: `${(after / (m.before || 1)) * 100}%` }} aria-hidden="true" />
                    <span>{`${after} ${unit} (${percent(reductionRate(m.before!, after))})`}</span>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {groups.map(({ g, text }) => text && <p key={g.id} className="outcome-combined"><strong>{loc(text)}</strong></p>)}
    </Section>
  );
}

export function MetricsTable() {
  const { t, loc, opt, project, value } = useText();
  return (
    <Section id="impact-metrics" title={t('impact.sections.metrics')}>
      <div className="matrix-wrap">
        <table className="matrix">
          <caption>{t('impact.metricsCaption')}</caption>
          <thead>
            <tr>
              {(['id', 'project', 'name', 'value', 'unit', 'evidence', 'period', 'method', 'sample', 'assumptions', 'source', 'verified'] as const).map((c) => (
                <th key={c} scope="col">{t(`impact.cols.${c}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {metrics.map((m) => (
              <tr key={m.id}>
                <th scope="row">{m.id}</th>
                <td>{project(m.projectId)}</td>
                <td>{loc(m.name)}</td>
                <td>{value(m)}</td>
                <td>{t(`impact.units.${UNIT_KEY[m.unit]}`)}</td>
                <td>
                  {t(`impact.evidenceTypes.${m.evidence}`)}
                  {m.evidence === 'MEASURED' && m.method === null && (
                    <>
                      <br />
                      <small>{t('impact.methodMissing')}</small>
                    </>
                  )}
                </td>
                <td>{opt(m.period)}</td>
                <td>{opt(m.method)}</td>
                <td>{opt(m.sample)}</td>
                <td>{opt(m.assumptions)}</td>
                <td>{opt(m.source)}</td>
                <td>{m.verifiedAt ?? t('impact.notProvided')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

export function EvidenceClasses({ simulationCount }: { simulationCount: number }) {
  const { t } = useI18n();
  return (
    <Section id="impact-classes" title={t('impact.sections.evidence')}>
      <dl className="status-list">
        {EVIDENCE_ORDER.map((e) => (
          <div key={e}>
            <dt>{t(`impact.evidenceTypes.${e}`)}</dt>
            <dd>{t(`impact.evidenceDesc.${e}`)}</dd>
          </div>
        ))}
      </dl>
      <ul>
        {(['r1', 'r2', 'r3', 'r4'] as const).map((r) => (
          <li key={r}>{t(`impact.rules.${r}`)}</li>
        ))}
      </ul>
      <EvidenceTally simulationCount={simulationCount} testIds={false} />
    </Section>
  );
}

export function Methodology() {
  const { t, loc } = useText();
  return (
    <Section id="impact-method" title={t('impact.sections.methodology')}>
      <ul>
        {metrics.map((m) => (
          <li key={m.id}>
            <b>{m.id} {loc(m.name)}</b>: {m.method ? loc(m.method) : m.evidence === 'NOT_MEASURED' ? t('impact.evidenceTypes.NOT_MEASURED') : t('impact.methodUnknown')}
          </li>
        ))}
      </ul>
      <p className="muted">{t('impact.methodPrinciple')}</p>
    </Section>
  );
}

export function Benefits() {
  const { t, loc, project } = useText();
  if (benefits.length === 0) return null;
  return (
    <Section id="impact-benefits" title={t('impact.sections.benefits')}>
      <ul>
        {benefits.map((b, i) => (
          <li key={i}>
            <span className="badge">{project(b.projectId)}</span> {loc(b.text)}
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function Limitations() {
  const { t } = useI18n();
  return (
    <Section id="impact-limits" title={t('impact.sections.limitations')}>
      <ul>
        {(['l1', 'l2', 'l3', 'l4'] as const).map((k) => (
          <li key={k}>{t(`impact.limits.${k}`)}</li>
        ))}
      </ul>
    </Section>
  );
}
