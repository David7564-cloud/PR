import { z } from 'zod';
import { localizedSchema as localized } from '@shared/registry/schema';

const text = z.string().trim().min(1);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');

const careerSchema = z
  .object({
    id: slug,
    kind: z.enum(['business', 'ax']),
    start: ym,
    end: ym.nullable(),
    title: localized,
    headline: localized,
    items: z.array(localized).min(1),
    relatedProjects: z.array(slug),
  })
  .strict()
  .refine((c) => c.end === null || c.end >= c.start, { message: 'end 는 start 와 같거나 뒤', path: ['end'] });

export const profileSchema = z
  .object({
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    updated: date,
    identity: z.object({ nameEn: text, kicker: localized, headline: localized, summary: localized }).strict(),
    careers: z.array(careerSchema).min(1),
    competencies: z.array(z.object({ id: slug, title: localized, desc: localized, projects: z.array(slug) }).strict()).min(1),
    featured: z.array(slug).min(1).max(3),
    aiPrinciples: z.array(localized).min(1),
    workPrinciples: z.array(localized).min(1),
    interests: z.array(localized).min(1),
    collaboration: z.array(localized).min(1),
    direction: localized,
    contact: z.object({ github: z.string().regex(/^https:\/\/github\.com\/[A-Za-z0-9-]+$/, 'github.com/<계정> 형식') }).strict(),
  })
  .strict();

export type Profile = z.infer<typeof profileSchema>;
export type Career = Profile['careers'][number];
export type ProfileParse = { ok: true; profile: Profile } | { ok: false; errors: string[] };

export function parseProfile(json: unknown): ProfileParse {
  const r = profileSchema.safeParse(json);
  if (r.success) return { ok: true, profile: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
}

/** 공개 레지스트리에 없는 프로젝트 id 참조와 경력 id 중복. */
export function profileRefErrors(p: Profile, ids: readonly string[]): string[] {
  const known = new Set(ids);
  const errors: string[] = [];
  const check = (where: string, list: readonly string[]) => {
    for (const id of list) if (!known.has(id)) errors.push(`${where}: 공개 레지스트리에 없는 프로젝트 "${id}"`);
  };
  p.careers.forEach((c) => check(`careers.${c.id}.relatedProjects`, c.relatedProjects));
  p.competencies.forEach((c) => check(`competencies.${c.id}.projects`, c.projects));
  check('featured', p.featured);
  const seen = new Set<string>();
  for (const c of p.careers) {
    if (seen.has(c.id)) errors.push(`careers: id 중복 "${c.id}"`);
    seen.add(c.id);
  }
  return errors;
}
