import { EVIDENCE_TYPES, type EvidenceType } from './constants';
import type { RegistryEntry } from './aggregate';

/** 마지막 검증일 = 자동 테스트 기록일(tests.updated). 없으면 null. */
export function lastVerifiedAt(e: Pick<RegistryEntry, 'tests'>): string | null {
  return e.tests?.updated ?? null;
}

export interface EvidenceCount { type: EvidenceType; count: number }

/** 근거 유형별 프로젝트 수. EVIDENCE_TYPES 순서, 0건 유형과 status 없는 항목은 뺀다. */
export function evidenceCounts(entries: readonly Pick<RegistryEntry, 'status'>[]): EvidenceCount[] {
  return EVIDENCE_TYPES.map((type) => ({ type, count: entries.filter((e) => e.status?.evidenceType === type).length })).filter((c) => c.count > 0);
}
