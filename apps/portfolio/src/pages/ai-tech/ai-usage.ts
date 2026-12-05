import { CAPABILITIES, type Capability } from '@shared/registry/constants';
import type { RegistryEntry } from '@shared/registry/aggregate';
import type { Localized } from '@shared/registry/schema';

export type MockAi = 'mock-llm' | 'rule-based';
export interface AiUsageRow { id: string; title: Localized; assisted: true; original: Localized[]; mock: MockAi | null }

/** AI 활용 3종: 이 저장소의 AI 보조 개발(전부), 원본 서비스 실행 중 AI(origin=original), 공개 데모의 Mock AI. */
export function aiUsageRows(entries: readonly RegistryEntry[]): AiUsageRow[] {
  return entries.map((e) => {
    const mode = e.status?.aiIntegrationMode;
    return {
      id: e.id,
      title: e.title,
      assisted: true,
      original: e.aiUsage.filter((u) => u.origin === 'original').map((u) => u.text),
      mock: mode === 'mock-llm' || mode === 'rule-based' ? mode : null,
    };
  });
}

/** 프로젝트가 1개 이상인 역량만. CAPABILITIES 순서를 지킨다. */
export function usedCapabilities(entries: readonly RegistryEntry[]): Capability[] {
  return CAPABILITIES.filter((c) => entries.some((e) => e.capabilities.includes(c)));
}
