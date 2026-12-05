import { describe, expect, it } from 'vitest';
import { aiUsageRows, usedCapabilities } from '@app/pages/ai-tech/ai-usage';
import type { RegistryEntry } from '@shared/registry/aggregate';

const L = (s: string) => ({ ko: s, en: s });
const entry = (over: Partial<RegistryEntry>) => ({ id: 'x', title: L('X'), aiUsage: [], capabilities: [], ...over }) as unknown as RegistryEntry;

describe('aiUsageRows', () => {
  it('AI 보조 개발은 모두 true, 원본 AI 는 origin=original 문장만, Mock AI 는 mock-llm·rule-based 만', () => {
    const rows = aiUsageRows([
      entry({ id: 'a', aiUsage: [{ origin: 'original', text: L('원본') }, { origin: 'added', text: L('추가') }], status: { aiIntegrationMode: 'mock-llm' } as never }),
      entry({ id: 'b', status: { aiIntegrationMode: 'rule-based' } as never }),
      entry({ id: 'c', status: { aiIntegrationMode: 'none' } as never }),
      entry({ id: 'd' }),
    ]);
    expect(rows.map((r) => r.assisted)).toEqual([true, true, true, true]);
    expect(rows.map((r) => r.original.map((o) => o.ko))).toEqual([['원본'], [], [], []]);
    expect(rows.map((r) => r.mock)).toEqual(['mock-llm', 'rule-based', null, null]);
  });
});

describe('usedCapabilities', () => {
  it('프로젝트가 1개 이상인 역량만 원래 순서로', () => {
    expect(usedCapabilities([entry({ capabilities: ['security', 'prompt-design'] })])).toEqual(['prompt-design', 'security']);
  });
});
