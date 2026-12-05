import type { ReactNode } from 'react';
import { cards, formatCardValue, isPair, metricById, UNIT_KEY, type ImpactCard } from '@shared/content/impact';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { caseSectionIds, type CaseSectionId } from '@shared/registry/case-study';
import type { CaseSource, Localized } from '@shared/registry/schema';
import { SectionToc } from './SectionToc';

function SourceBadge({ source }: { source: CaseSource }) {
  const { t } = useI18n();
  return <span className={`badge source-badge source-${source}`}>{t(`caseStudy.source.${source}`)}</span>;
}

function CaseSection({ id, title, children }: { id: CaseSectionId; title: string; children: ReactNode }) {
  return (
    <section id={id} className="detail-section" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** 사례 결과에 보일 카드. 카드의 지표가 모두 사례 지표 안에 있을 때만 고른다(연결하지 않은 지표의 근거가 섞이지 않게). */
export function caseResultCards(metricIds: readonly string[], list: readonly ImpactCard[]): ImpactCard[] {
  return list.filter((c) => c.metricIds.length > 0 && c.metricIds.every((id) => metricIds.includes(id)));
}

/** STAR 사례 보기. 항목마다 출처(원본 업무 / 공개 재구현)를 글자 배지로 단다. 커밋 sha 는 다루지 않는다. */
export function CaseStudyView({ entry, onSelect }: { entry: RegistryEntry; onSelect: (id: string) => void }) {
  const { t, loc } = useI18n();
  const cs = entry.caseStudy!;
  const ids = caseSectionIds(entry);
  const title = (id: CaseSectionId) => t(`caseStudy.sections.${id}`);
  const items = (list: readonly { text: Localized; source: CaseSource }[]) => (
    <ul className="case-items">
      {list.map((x, i) => (
        <li key={i}>
          <SourceBadge source={x.source} /> {loc(x.text)}
        </li>
      ))}
    </ul>
  );
  const resultCards = caseResultCards(cs.result.metricIds, cards);
  const limits = entry.status?.knownLimitations ?? [];
  const future = entry.story?.future ?? [];
  const plain = (list: readonly Localized[]) => (
    <ul>
      {list.map((x, i) => (
        <li key={i}>{loc(x)}</li>
      ))}
    </ul>
  );
  const body: Record<CaseSectionId, ReactNode> = {
    situation: items(cs.situation),
    task: items(cs.task),
    decisions: (
      <ol className="case-decisions">
        {cs.decisions.map((d, i) => (
          <li key={i} className="panel">
            <p>
              <SourceBadge source={d.source} /> <b>{loc(d.decision)}</b>
            </p>
            <p>
              {t('detail.decision.why')}: {loc(d.why)}
            </p>
            {d.alternatives.map((a, j) => (
              <div key={j} className="alt-block">
                <p className="muted">
                  {t('caseStudy.alternative')}: {loc(a.option)}
                </p>
                <dl className="alt-cols">
                  <div>
                    <dt>{t('caseStudy.pros')}</dt>
                    <dd>{a.pros ? loc(a.pros) : t('caseStudy.notProvided')}</dd>
                  </div>
                  <div>
                    <dt>{t('caseStudy.cons')}</dt>
                    <dd>{a.cons ? loc(a.cons) : t('caseStudy.notProvided')}</dd>
                  </div>
                </dl>
              </div>
            ))}
          </li>
        ))}
      </ol>
    ),
    actions: (['me', 'ai', 'both'] as const)
      .map((who) => ({ who, list: cs.actions.filter((a) => a.who === who) }))
      .filter((g) => g.list.length > 0)
      .map((g) => (
        <div key={g.who}>
          <h3>{t(`caseStudy.who.${g.who}`)}</h3>
          {items(g.list)}
        </div>
      )),
    result: (
      <>
        {resultCards.length === 0 ? (
          <p className="muted">{t('caseStudy.noMetric')}</p>
        ) : (
          <div className="grid-cards">
            {resultCards.map((c) => {
              const ms = c.metricIds.map((id) => metricById(id)!);
              // 개선 후 값이 없는 전후 지표는 성과가 아니라 개선 전 기준값이다. 라벨과 단위로 밝힌다.
              const baseline = ms.length === 1 && isPair(ms[0]) && ms[0].after == null ? ms[0] : undefined;
              const notes = [...new Set(ms.map((m) => t(`impact.evidenceTypes.${m.evidence}`)))];
              // Impact 지표 표와 같은 보조 라벨. 그 라벨에 본인 제공이 들어 있으면 따로 붙이지 않는다.
              if (ms.some((m) => m.evidence === 'MEASURED' && m.method === null)) notes.push(t('impact.methodMissing'));
              else if (ms.some((m) => m.reporter === 'self')) notes.push(t('status.evidence.self-reported'));
              return (
                <div key={c.id} className="panel">
                  <p className="outcome-label">{baseline ? t('caseStudy.baseline') : loc(c.title)}</p>
                  <strong className="outcome-value">
                    {formatCardValue(c)}
                    {baseline && ` ${t(`impact.units.${UNIT_KEY[baseline.unit]}`)}`}
                  </strong>
                  <p className="outcome-detail">{loc(c.detail)}</p>
                  <small>{notes.join(' · ')}</small>
                </div>
              );
            })}
          </div>
        )}
        {cs.result.notes.length > 0 && items(cs.result.notes)}
      </>
    ),
    errors: (
      <ol className="case-errors">
        {cs.errors.map((e, i) => (
          <li key={i} className="panel">
            <SourceBadge source={e.source} />
            <dl className="case-steps">
              {(['problem', 'cause', 'fix', 'verification'] as const).map((k) => (
                <div key={k}>
                  <dt>{t(`caseStudy.errorParts.${k}`)}</dt>
                  <dd>{loc(e[k])}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
    ),
    learning: items(cs.learning),
    'limits-next': (
      <>
        {limits.length > 0 && (
          <>
            <h3>{t('caseStudy.limits')}</h3>
            {plain(limits)}
          </>
        )}
        {future.length > 0 && (
          <>
            <h3>{t('caseStudy.next')}</h3>
            {plain(future)}
          </>
        )}
      </>
    ),
  };
  return (
    <div className="detail-layout">
      <SectionToc label={t('detail.toc')} items={ids.map((id) => ({ id, label: title(id) }))} onSelect={onSelect} />
      <div className="detail-body">
        {ids.map((id) => (
          <CaseSection key={id} id={id} title={title(id)}>
            {body[id]}
          </CaseSection>
        ))}
      </div>
    </div>
  );
}
