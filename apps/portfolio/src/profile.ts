import type { Profile } from '@shared/content/schema';
import data from '@shared/content/profile.json';
import type { RegistryEntry } from '@shared/registry/aggregate';

/** 빌드 단계(scripts/build-registry.ts)에서 검증된 프로필. 브라우저 번들에는 zod 를 넣지 않는다(type import 만). */
export const profile = data as unknown as Profile;

export function featuredProjects(entries: RegistryEntry[]): RegistryEntry[] {
  return profile.featured
    .map((id) => entries.find((entry) => entry.id === id))
    .filter((entry): entry is RegistryEntry => entry !== undefined);
}
