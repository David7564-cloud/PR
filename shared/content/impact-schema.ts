import { z } from 'zod';
import { localizedSchema as localized } from '@shared/registry/schema';

// 빌드(scripts/build-registry.ts)와 테스트에서만 import 한다. 앱은 impact.ts 의 타입 단언을 쓴다(zod 번들 제외).
export const EVIDENCE = ['MEASURED', 'BENCHMARK', 'SIMULATION', 'TARGET', 'NOT_MEASURED'] as const;
export type Evidence = (typeof EVIDENCE)[number];
export const UNITS = ['min/day', 'percent', 'count', 'people'] as const;

const metricId = z.string().regex(/^[A-Z][0-9]{2}[a-z]?$/, '지표 id 는 M01, M04a 형식');
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const num = z.number().finite().nonnegative();
const TEST_WORD = /테스트|\btests?\b|\bspec\b|\be2e\b/i;

const metricSchema = z
  .object({
    id: metricId,
    projectId: slug.nullable(),
    name: localized,
    value: num.nullable().optional(),
    before: num.nullable().optional(),
    after: num.nullable().optional(),
    lowerBound: z.boolean().optional(),
    unit: z.enum(UNITS),
    detail: localized.nullable(),
    evidence: z.enum(EVIDENCE),
    reporter: z.enum(['self', 'demo']),
    period: localized.nullable(),
    method: localized.nullable(),
    sample: localized.nullable(),
    assumptions: localized.nullable(),
    source: localized.nullable(),
    verifiedAt: date.nullable(),
    combine: slug.optional(),
  })
  .strict()
  .superRefine((m, ctx) => {
    const single = m.value !== undefined;
    const pair = m.before !== undefined || m.after !== undefined;
    if (single === pair) ctx.addIssue({ code: 'custom', message: 'value 와 before/after 중 정확히 한 모양만 쓴다' });
    if (pair && (m.before === undefined || m.before === null)) ctx.addIssue({ code: 'custom', message: 'before/after 모양은 before 가 필요' });
    const result = single ? m.value : m.after;
    const missing = result === null || result === undefined;
    if (missing !== (m.evidence === 'NOT_MEASURED')) ctx.addIssue({ code: 'custom', message: '결과 값이 null 이면 NOT_MEASURED, NOT_MEASURED 이면 결과 값 null' });
    if (TEST_WORD.test(m.name.ko) || TEST_WORD.test(m.name.en)) ctx.addIssue({ code: 'custom', message: '지표 이름에 테스트 관련 단어 금지(테스트 수는 업무 성과가 아님)' });
    if (m.evidence === 'MEASURED' && m.reporter !== 'self') ctx.addIssue({ code: 'custom', message: 'MEASURED 는 reporter=self' });
    if (m.evidence === 'SIMULATION' && m.reporter !== 'demo') ctx.addIssue({ code: 'custom', message: 'SIMULATION 은 reporter=demo' });
  });

export const impactSchema = z
  .object({
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    updated: date,
    metrics: z.array(metricSchema).min(1),
    cards: z.array(z.object({ id: slug, metricIds: z.array(metricId).min(1), title: localized, detail: localized }).strict()),
    combineGroups: z.array(z.object({ id: slug, label: localized }).strict()),
    benefits: z.array(z.object({ projectId: slug.nullable(), text: localized }).strict()),
  })
  .strict();

export type Impact = z.infer<typeof impactSchema>;
export type Metric = Impact['metrics'][number];
export type ImpactCard = Impact['cards'][number];
export type ImpactParse = { ok: true; impact: Impact } | { ok: false; errors: string[] };

export function parseImpact(json: unknown): ImpactParse {
  const r = impactSchema.safeParse(json);
  if (r.success) return { ok: true, impact: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
}

/** 프로젝트·지표·합산 그룹 참조와 id 중복. */
export function impactRefErrors(impact: Impact, projectIds: readonly string[]): string[] {
  const errors: string[] = [];
  const known = new Set(projectIds);
  const ids = new Set<string>();
  for (const m of impact.metrics) {
    if (ids.has(m.id)) errors.push(`metrics: id 중복 "${m.id}"`);
    ids.add(m.id);
    if (m.projectId !== null && !known.has(m.projectId)) errors.push(`metrics.${m.id}: 없는 프로젝트 "${m.projectId}"`);
    if (m.combine && !impact.combineGroups.some((g) => g.id === m.combine)) errors.push(`metrics.${m.id}: 없는 합산 그룹 "${m.combine}"`);
  }
  for (const c of impact.cards) for (const id of c.metricIds) if (!ids.has(id)) errors.push(`cards.${c.id}: 없는 지표 "${id}"`);
  for (const b of impact.benefits) if (b.projectId !== null && !known.has(b.projectId)) errors.push(`benefits: 없는 프로젝트 "${b.projectId}"`);
  for (const g of impact.combineGroups) {
    const ms = impact.metrics.filter((m) => m.combine === g.id);
    if (ms.length < 2) errors.push(`combineGroups.${g.id}: 지표가 2개 이상이어야 함`);
    if (new Set(ms.map((m) => m.unit)).size > 1) errors.push(`combineGroups.${g.id}: 단위가 다른 지표는 합산할 수 없음`);
    if (ms.some((m) => m.before == null || m.after == null)) errors.push(`combineGroups.${g.id}: 전후 값이 모두 있는 지표만 합산`);
  }
  return errors;
}

/** 빌드를 막지 않는 경고(MEASURED 인데 측정 방법이 비었음). */
export function impactWarnings(impact: Impact): string[] {
  return impact.metrics.filter((m) => m.evidence === 'MEASURED' && m.method === null).map((m) => `metrics.${m.id}: MEASURED 인데 method 가 비어 있음(화면에 "측정 방법 미제공" 표시)`);
}
