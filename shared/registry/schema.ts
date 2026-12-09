import { z } from 'zod';
import {
  AI_INTEGRATION_MODES, CAPABILITIES, CATEGORIES, DEMO_MODES, EVIDENCE_TYPES, FOCUS_AREAS,
  IMPLEMENTATION_STATUSES, PRODUCTION_USAGE, PROJECT_TYPES, RESERVED_IDS,
} from './constants';

// 상수는 zod 없는 constants.ts 에 두고 여기서 재수출한다(기존 import 경로 유지).
export {
  AI_INTEGRATION_MODES, CAPABILITIES, CATEGORIES, CONTRIBUTION_KEYS, DEMO_MODES, EVIDENCE_TYPES, FOCUS_AREAS, GATE_KEYS,
  IMPLEMENTATION_STATUSES, OWN_CONTRIBUTION_KEYS, PLACEHOLDER, PRODUCTION_USAGE, PROJECT_TYPES, RESERVED_IDS,
} from './constants';
export type { Capability, Category, ContributionKey, EvidenceType, FocusArea, GateKey, ProjectType } from './constants';

const text = z.string().trim().min(1);
const localized = z.object({ ko: text, en: text }).strict();
export type Localized = z.infer<typeof localized>;
export const localizedSchema = localized;

const gateSchema = z.object({
  registered: z.boolean(),
  permission: z.boolean(),
  securityScan: z.boolean(),
  generalized: z.boolean(),
  reimplemented: z.boolean(),
  syntheticData: z.boolean(),
  demo: z.boolean(),
  listed: z.boolean(),
  tested: z.boolean(),
  publishApproved: z.boolean(),
}).strict();

const architectureSchema = z
  .object({
    nodes: z.array(z.object({ id: z.string().min(1), label: localized }).strict()).min(1),
    edges: z.array(z.tuple([z.string(), z.string()])),
  })
  .strict();

const statusSchema = z
  .object({
    implementationStatus: z.enum(IMPLEMENTATION_STATUSES),
    demoMode: z.enum(DEMO_MODES),
    aiIntegrationMode: z.enum(AI_INTEGRATION_MODES),
    productionUsageStatus: z.enum(PRODUCTION_USAGE),
    evidenceType: z.enum(EVIDENCE_TYPES),
    evidenceReference: text,
    knownLimitations: z.array(localized).min(1),
  })
  .strict();
export type ProjectStatus = z.infer<typeof statusSchema>;

const storySchema = z
  .object({
    context: localized,
    decisions: z.array(z.object({ decision: localized, why: localized, alternatives: localized.optional() }).strict()).min(1),
    beforeAfter: z.object({ before: localized, after: localized }).strict(),
    future: z.array(localized).default([]),
  })
  .strict();
export type ProjectStory = z.infer<typeof storySchema>;

const SOURCES = ['original', 'rebuild'] as const;
const source = z.enum(SOURCES);
const caseItem = z.object({ text: localized, source }).strict();
const HAS_DIGIT = /\d/;

export const caseStudySchema = z
  .object({
    situation: z.array(caseItem).min(1),
    task: z.array(caseItem).min(1),
    decisions: z
      .array(
        z
          .object({
            decision: localized,
            why: localized,
            source,
            alternatives: z
              .array(
                z
                  .object({ option: localized, pros: localized.optional(), cons: localized.optional() })
                  .strict()
                  .refine((a) => a.pros !== undefined || a.cons !== undefined, '대안에는 장점이나 단점 중 하나가 필요합니다'),
              )
              .default([]),
          })
          .strict(),
      )
      .min(1)
      .refine((ds) => ds.some((d) => d.alternatives.length > 0), '대안이 있는 결정이 1개 이상 필요합니다'),
    actions: z.array(z.object({ who: z.enum(['me', 'ai', 'both']), text: localized, source }).strict()).min(1),
    result: z
      .object({ metricIds: z.array(z.string().min(1)), notes: z.array(caseItem).default([]) })
      .strict()
      .refine(
        (r) => r.metricIds.length > 0 || !r.notes.some((n) => HAS_DIGIT.test(n.text.ko) || HAS_DIGIT.test(n.text.en)),
        '숫자가 있는 결과 문장은 metricIds 가 필요합니다',
      ),
    errors: z
      .array(z.object({ problem: localized, cause: localized, fix: localized, verification: localized, source }).strict())
      .min(1),
    learning: z.array(caseItem).min(1),
  })
  .strict();
export type CaseStudy = z.infer<typeof caseStudySchema>;
export type CaseSource = (typeof SOURCES)[number];

const contributionSchema = z
  .object({
    problem: z.array(localized).default([]),
    requirements: z.array(localized).default([]),
    design: z.array(localized).default([]),
    rules: z.array(localized).default([]),
    aiAssisted: z.array(localized).default([]),
    verification: z.array(localized).default([]),
    rebuild: z.array(localized).default([]),
    unverified: z.array(localized).default([]),
  })
  .strict();

/** YYYY-MM-DD 이고 실제로 존재하는 날짜인지(UTC 왕복 비교). */
function isRealDate(s: string): boolean {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function duplicates<T>(items: readonly T[], key: (x: T) => string = String): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const x of items) {
    const k = key(x);
    if (seen.has(k)) dup.add(k);
    seen.add(k);
  }
  return [...dup];
}

export const manifestSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'id 는 소문자·숫자·하이픈'),
    type: z.enum(PROJECT_TYPES),
    category: z.enum(CATEGORIES),
    secondaryCategories: z.array(z.enum(CATEGORIES)).default([]),
    featured: z.boolean().default(false),
    order: z.number().int().default(100),
    route: z.string().optional(),
    title: localized,
    summary: localized,
    problem: localized,
    solution: localized,
    features: z.array(z.object({ id: z.string().min(1), kind: z.enum(['live', 'simulated']), label: localized }).strict()).min(1),
    automations: z.array(z.string()).default([]),
    stack: z.array(z.string().min(1)).min(1),
    aiUsage: z.array(z.object({ origin: z.enum(['original', 'added']), text: localized }).strict()).default([]),
    capabilities: z.array(z.enum(CAPABILITIES)).default([]),
    focusAreas: z.array(z.enum(FOCUS_AREAS)).min(1).optional(),
    status: statusSchema.optional(),
    story: storySchema.optional(),
    caseStudy: caseStudySchema.optional(),
    workflow: z
      .object({ input: localized, processing: localized, agent: localized, validation: localized, output: localized, feedback: localized })
      .strict(),
    architecture: architectureSchema.optional(),
    contribution: contributionSchema,
    lessons: z.array(localized).default([]),
    tests: z
      .object({
        unit: z.number().int().nonnegative(),
        e2e: z.number().int().nonnegative(),
        updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate, '존재하지 않는 날짜'),
      })
      .strict()
      .optional(),
    gate: gateSchema,
  })
  .strict()
  .superRefine((m, ctx) => {
    const ids = new Set(m.features.map((f) => f.id));
    if (ids.size !== m.features.length) ctx.addIssue({ code: 'custom', message: 'features.id 중복', path: ['features'] });
    for (const a of m.automations) {
      if (!ids.has(a)) ctx.addIssue({ code: 'custom', message: `automations 의 "${a}" 가 features 에 없음`, path: ['automations'] });
    }
    const uniques: [string, readonly string[]][] = [
      ['stack', m.stack],
      ['secondaryCategories', m.secondaryCategories],
      ['capabilities', m.capabilities],
      ['automations', m.automations],
      ['focusAreas', m.focusAreas ?? []],
    ];
    for (const [field, list] of uniques) {
      for (const d of duplicates(list)) ctx.addIssue({ code: 'custom', message: `${field} 중복 "${d}"`, path: [field] });
    }
    if (m.type === 'case-study' && m.route !== undefined) ctx.addIssue({ code: 'custom', message: 'case-study 는 route 를 가질 수 없음', path: ['route'] });
    if (m.type === 'live-demo' && !m.route) ctx.addIssue({ code: 'custom', message: 'live-demo 는 route 필수', path: ['route'] });
    if (m.route && m.route !== `/demo/${m.id}`) ctx.addIssue({ code: 'custom', message: 'route 는 /demo/<id> 형식', path: ['route'] });
    if ((RESERVED_IDS as readonly string[]).includes(m.id)) ctx.addIssue({ code: 'custom', message: `예약된 id "${m.id}"`, path: ['id'] });
    if (m.status) {
      const s = m.status;
      // in-development 는 데모가 끝나기 전에 목록에 먼저 올리는 프로젝트용으로 예약된 값이다.
      // 1단계에서는 공개 항목이 쓰지 않는다(live-demo 는 live-demo, case-study 는 design-only 만 허용).
      if (m.type === 'live-demo' && (s.implementationStatus !== 'live-demo' || s.demoMode !== 'synthetic-static')) {
        ctx.addIssue({ code: 'custom', message: 'live-demo 의 status 는 implementationStatus=live-demo, demoMode=synthetic-static', path: ['status'] });
      }
      if (m.type === 'case-study' && (s.implementationStatus !== 'design-only' || s.demoMode !== 'none')) {
        ctx.addIssue({ code: 'custom', message: 'case-study 의 status 는 implementationStatus=design-only, demoMode=none', path: ['status'] });
      }
      if (s.evidenceType === 'automated-tests' && !m.tests) {
        ctx.addIssue({ code: 'custom', message: 'evidenceType=automated-tests 는 tests 기록 필요', path: ['status'] });
      }
    }
    if (m.architecture) {
      for (const d of duplicates(m.architecture.nodes.map((n) => n.id))) {
        ctx.addIssue({ code: 'custom', message: `노드 id 중복 "${d}"`, path: ['architecture'] });
      }
      for (const d of duplicates(m.architecture.edges, ([a, b]) => JSON.stringify([a, b]))) {
        ctx.addIssue({ code: 'custom', message: `엣지 중복 ${d}`, path: ['architecture'] });
      }
      const nodes = new Set(m.architecture.nodes.map((n) => n.id));
      for (const [a, b] of m.architecture.edges) {
        if (!nodes.has(a) || !nodes.has(b)) ctx.addIssue({ code: 'custom', message: `없는 노드 엣지 ${a}→${b}`, path: ['architecture'] });
      }
    }
  });

export type Manifest = z.infer<typeof manifestSchema>;

export type ParseResult = { ok: true; manifest: Manifest } | { ok: false; errors: string[] };

export function parseManifest(json: unknown): ParseResult {
  const r = manifestSchema.safeParse(json);
  if (r.success) return { ok: true, manifest: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
}
