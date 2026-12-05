import type { Manifest } from './schema';

export const CASE_SECTIONS = ['situation', 'task', 'decisions', 'actions', 'result', 'errors', 'learning', 'limits-next'] as const;
export type CaseSectionId = (typeof CASE_SECTIONS)[number];

type CaseHolder = Pick<Manifest, 'caseStudy' | 'status' | 'story'>;

/** 사례 보기에 보일 섹션. limits-next 는 개요의 한계와 future 가 모두 비면 뺀다(빈 섹션은 숨기는 상세 페이지 규칙과 같음). */
export function caseSectionIds(m: CaseHolder): CaseSectionId[] {
  const hasNext = (m.status?.knownLimitations.length ?? 0) > 0 || (m.story?.future.length ?? 0) > 0;
  return CASE_SECTIONS.filter((s) => s !== 'limits-next' || hasNext);
}

/** result.metricIds 가 impact.json 에 있는지. */
export function caseMetricErrors(entries: readonly (Pick<Manifest, 'id'> & CaseHolder)[], metricIds: readonly string[]): string[] {
  return entries.flatMap((e) => (e.caseStudy?.result.metricIds ?? []).filter((id) => !metricIds.includes(id)).map((id) => `${e.id}: 없는 지표 ${id}`));
}
