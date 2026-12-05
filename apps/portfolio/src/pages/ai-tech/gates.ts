import { GATE_KEYS, type GateKey } from '@shared/registry/constants';
import type { RegistryEntry } from '@shared/registry/aggregate';

export interface GateTally { total: number; byGate: { key: GateKey; passed: number }[] }

/** 공개 게이트 통과 현황. 레지스트리에 실린 항목 기준으로 센다(운영 빌드에는 공개 승인을 뺀 9단계를 통과한 항목만 실리고, 공개 승인은 최종 export 가 확인한다). */
export function gateTally(entries: readonly Pick<RegistryEntry, 'gate'>[]): GateTally {
  return {
    total: entries.length,
    byGate: GATE_KEYS.map((key) => ({ key, passed: entries.filter((e) => e.gate[key] === true).length })),
  };
}
