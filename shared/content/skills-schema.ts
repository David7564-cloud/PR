import { z } from 'zod';
import { localizedSchema as localized } from '@shared/registry/schema';

// 빌드(scripts/build-registry.ts)·export·테스트에서만 import 한다. 앱은 skills.ts 의 타입 단언을 쓴다(zod 번들 제외).
export const LEVELS = ['practical', 'hands-on', 'familiar', 'learning'] as const;
export type Level = (typeof LEVELS)[number];
export const EVIDENCE_KINDS = ['self-reported', 'public-repo', 'both'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');

const skillSchema = z
  .object({
    id: slug,
    name: localized,
    purpose: localized,
    projects: z.array(slug),
    scope: localized,
    evidence: localized,
    evidenceKind: z.enum(EVIDENCE_KINDS),
    limits: localized,
    level: z.enum(LEVELS),
    confirmed: z.boolean(),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.level === 'hands-on' && s.evidenceKind === 'self-reported') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${s.id}: hands-on 은 공개 저장소 근거가 필요합니다` });
    }
    if (s.level === 'practical' && s.evidenceKind === 'public-repo') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${s.id}: practical 은 본인 제공 근거가 필요합니다` });
    }
  });

export const skillsSchema = z
  .object({ version: z.literal(1), updated: date, skills: z.array(skillSchema).min(1) })
  .strict()
  .superRefine((f, ctx) => {
    const seen = new Set<string>();
    for (const s of f.skills) {
      if (seen.has(s.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `id 중복: ${s.id}` });
      seen.add(s.id);
    }
  });

export type Skill = z.infer<typeof skillSchema>;
export type SkillsFile = z.infer<typeof skillsSchema>;

export function parseSkills(raw: unknown): { ok: true; file: SkillsFile } | { ok: false; errors: string[] } {
  const r = skillsSchema.safeParse(raw);
  if (r.success) return { ok: true, file: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
}

export function skillsRefErrors(file: SkillsFile, projectIds: readonly string[]): string[] {
  return file.skills.flatMap((s) => s.projects.filter((p) => !projectIds.includes(p)).map((p) => `${s.id}: 없는 프로젝트 ${p}`));
}

export function skillsWarnings(file: SkillsFile): string[] {
  return file.skills.filter((s) => !s.confirmed).map((s) => `${s.id}: 사용자 확인 전(confirmed=false)`);
}
