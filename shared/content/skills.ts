import type { EvidenceKind, Level, Skill, SkillsFile } from './skills-schema';
import data from './skills.json';

/** scripts/build-registry.ts 가 검증한 기술 목록. 브라우저 번들에는 zod 를 넣지 않는다(type import 만). */
export const skillsFile = data as unknown as SkillsFile;
export const skills: readonly Skill[] = skillsFile.skills;
export type { EvidenceKind, Level, Skill };
export const LEVEL_ORDER: readonly Level[] = ['practical', 'hands-on', 'familiar', 'learning'];

export function skillsByLevel(list: readonly Skill[] = skills): { level: Level; items: Skill[] }[] {
  return LEVEL_ORDER.map((level) => ({ level, items: list.filter((s) => s.level === level) })).filter((g) => g.items.length > 0);
}

export function unconfirmedSkills(list: readonly Skill[] = skills): string[] {
  return list.filter((s) => !s.confirmed).map((s) => s.id);
}
