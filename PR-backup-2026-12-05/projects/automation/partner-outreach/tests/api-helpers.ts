import { callApi } from '@shared/demo-kit/callApi';
import { createMockApi } from '@shared/mock-api/router';
import { createMemoryStore } from '@shared/mock-api/store';
import type { Scenario } from '@synthetic/scenarios';
import { API, type CollectResult, type Lead, type LeadsData } from '../domain';
import { createOutreachLLM, registerPartnerOutreach } from '../handlers';
import { FAST_API, FAST_LLM, NOW } from './helpers';

/** 지연 0·무작위 오류 0 인 Mock API + 메모리 저장소. 시나리오 규칙만 결정적으로 적용된다. */
export function setup(scenario: Scenario = 'normal', seed = 42) {
  const store = createMemoryStore();
  const api = createMockApi({ seed, scenario, store, ...FAST_API });
  registerPartnerOutreach(api, { llm: createOutreachLLM(seed, FAST_LLM), now: () => NOW });
  const call = <T>(spec: string, body?: unknown) => callApi<T>(api, spec, body);
  return { api, store, call };
}

export type Call = ReturnType<typeof setup>['call'];

/** 풀이 빌 때까지 수집한다(runIndex 1부터, attempt 1). */
export async function collectAll(call: Call): Promise<{ imported: number; duplicates: number }> {
  let imported = 0;
  let duplicates = 0;
  for (let run = 1; run <= 20; run++) {
    const r = await call<CollectResult>(`POST ${API}/collect`, { runIndex: run, attempt: 1 });
    imported += r.imported;
    duplicates += r.duplicates;
    if (r.remaining === 0) break;
  }
  return { imported, duplicates };
}

export async function leadsOf(call: Call): Promise<Lead[]> {
  return (await call<LeadsData>(`GET ${API}/leads`)).leads;
}

/**
 * 빈 시나리오 + 추가 후보 4건을 수집·제외 매칭한 상태.
 * 파트너가 없으므로 모두 '초안 대기'이고, extra-001~003 은 연락처 있음, extra-004 는 연락처 없음.
 */
export async function prepared() {
  const ctx = setup('empty');
  for (let i = 0; i < 4; i++) await ctx.call(`POST ${API}/sources/add`);
  await collectAll(ctx.call);
  await ctx.call(`POST ${API}/screen`);
  return ctx;
}
