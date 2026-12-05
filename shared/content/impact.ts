import type { Localized } from '@shared/registry/schema';
import type { Evidence, Impact, ImpactCard, Metric } from './impact-schema';
import data from './impact.json';

/** scripts/build-registry.ts 가 검증한 지표 데이터. 브라우저 번들에는 zod 를 넣지 않는다(type import 만). */
export const impact = data as unknown as Impact;
export const metrics: readonly Metric[] = impact.metrics;
export const cards: readonly ImpactCard[] = impact.cards;
export const benefits = impact.benefits;
export type { Evidence, ImpactCard, Metric };
export const EVIDENCE_ORDER: readonly Evidence[] = ['MEASURED', 'BENCHMARK', 'SIMULATION', 'TARGET', 'NOT_MEASURED'];
/** 지표 단위 → i18n `impact.units.*` 키. */
export const UNIT_KEY = { 'min/day': 'minPerDay', percent: 'percent', count: 'count', people: 'people' } as const;

export const outcomeNote: Localized = {
  ko: '실제 업무 성과는 본인 제공 수치입니다. 측정 기간은 일부 지표만 공개하고, 원자료는 비공개이며 독립 검증되지 않았습니다. 공개 데모의 테스트 결과와는 별개입니다.',
  en: 'Self-reported workplace figures, separate from public-demo tests. Measurement periods are shown for some metrics only; original records are not public or independently verified.',
};

export const metricById = (id: string): Metric | undefined => metrics.find((m) => m.id === id);
export const isPair = (m: Metric): boolean => m.before !== undefined;
/** 결과 값: 단일 값이면 value, 전후 값이면 after. null = 측정 안 함. */
const resultValue = (m: Metric): number | null => (isPair(m) ? (m.after ?? null) : (m.value ?? null));
export const reductionRate = (before: number, after: number): number => (before === 0 ? 0 : ((before - after) / before) * 100);
/** 소수 첫째 자리까지, 끝의 .0 은 지운다(95.0 → "95%"). */
export const percent = (n: number): string => `${Number(n.toFixed(1))}%`;

export function formatCardValue(card: ImpactCard): string {
  const ms = card.metricIds.map((id) => metricById(id)).filter((m): m is Metric => m !== undefined);
  if (ms.length > 1) return ms.map((m) => String(resultValue(m) ?? '-')).join(' / ');
  const m = ms[0];
  if (!m) return '-';
  if (isPair(m)) {
    if (m.before != null && m.after != null) return percent(reductionRate(m.before, m.after));
    return `${m.before}${m.lowerBound ? '+' : ''}`;
  }
  if (m.value == null) return '-';
  return m.unit === 'percent' ? `${m.value}%` : String(m.value);
}

/** V6 화면 호환 모양. before/after 는 둘 다 있을 때만 넣는다(막대 그래프용). */
export interface Outcome { id: string; title: Localized; value: string; detail: Localized; before?: number; after?: number }
export const outcomes: readonly Outcome[] = cards.map((c) => {
  const only = c.metricIds.length === 1 ? metricById(c.metricIds[0]) : undefined;
  const both = only && only.before != null && only.after != null;
  return { id: c.id, title: c.title, value: formatCardValue(c), detail: c.detail, ...(both ? { before: only!.before!, after: only!.after! } : {}) };
});

/** 합산 그룹 문장. 같은 combine 키를 가진 지표의 전후 합으로 계산한다(저장하지 않음). */
export function combinedFor(groupId: string): Localized | null {
  const g = impact.combineGroups.find((x) => x.id === groupId);
  const ms = metrics.filter((m) => m.combine === groupId);
  if (!g || ms.length === 0) return null;
  const before = ms.reduce((n, m) => n + (m.before ?? 0), 0);
  const after = ms.reduce((n, m) => n + (m.after ?? 0), 0);
  const saved = before - after;
  const rate = percent(reductionRate(before, after));
  return {
    ko: `${g.label.ko}: 일평균 ${before}분 → ${after}분, ${saved}분 절감 (${rate}). 다른 업무는 합산하지 않았습니다.`,
    en: `${g.label.en}: ${before} → ${after} min/day, saving ${saved} min (${rate}). Other tasks are excluded.`,
  };
}
export const combined: Localized = combinedFor('daily-time') ?? { ko: '', en: '' };

/** 근거 분류별 건수. SIMULATION 은 ROI 프리셋 수를 받는다(impact.json 에 저장하지 않음). */
export function evidenceTally(simulationCount: number): Record<Evidence, number> {
  const tally = Object.fromEntries(EVIDENCE_ORDER.map((e) => [e, 0])) as Record<Evidence, number>;
  for (const m of metrics) tally[m.evidence] += 1;
  tally.SIMULATION += simulationCount;
  return tally;
}
