import type { RegistryEntry } from './aggregate';

/** 마지막 검증일 = 자동 테스트 기록일(tests.updated). 없으면 null. */
export function lastVerifiedAt(e: Pick<RegistryEntry, 'tests'>): string | null {
  return e.tests?.updated ?? null;
}
