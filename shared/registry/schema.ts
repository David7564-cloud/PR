import { z } from 'zod';
import { CAPABILITIES, CATEGORIES, PROJECT_TYPES } from './constants';

// 상수는 zod 없는 constants.ts 에 두고 여기서 재수출한다(기존 import 경로 유지).
export { CAPABILITIES, CATEGORIES, GATE_KEYS, PLACEHOLDER, PROJECT_TYPES } from './constants';
export type { Capability, Category, GateKey, ProjectType } from './constants';

const text = z.string().trim().min(1);
const localized = z.object({ ko: text, en: text }).strict();
export type Localized = z.infer<typeof localized>;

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
    workflow: z
      .object({ input: localized, processing: localized, agent: localized, validation: localized, output: localized, feedback: localized })
      .strict(),
    architecture: architectureSchema.optional(),
    contribution: z.object({ me: z.array(localized), ai: z.array(localized), addedForPortfolio: z.array(localized) }).strict(),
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
    ];
    for (const [field, list] of uniques) {
      for (const d of duplicates(list)) ctx.addIssue({ code: 'custom', message: `${field} 중복 "${d}"`, path: [field] });
    }
    if (m.type === 'case-study' && m.route !== undefined) ctx.addIssue({ code: 'custom', message: 'case-study 는 route 를 가질 수 없음', path: ['route'] });
    if (m.type === 'live-demo' && !m.route) ctx.addIssue({ code: 'custom', message: 'live-demo 는 route 필수', path: ['route'] });
    if (m.route && m.route !== `/demo/${m.id}`) ctx.addIssue({ code: 'custom', message: 'route 는 /demo/<id> 형식', path: ['route'] });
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
