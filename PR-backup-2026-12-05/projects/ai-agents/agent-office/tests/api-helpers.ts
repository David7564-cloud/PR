import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { createMockApi } from '@shared/mock-api/router';
import { createMemoryStore } from '@shared/mock-api/store';
import type { Scenario } from '@synthetic/scenarios';
import { API, MAX_STEP_RETRIES, type PlanStep, type ProjectCandidate, type RunRecord } from '../domain';
import { createAgentOfficeLLM, registerAgentOffice } from '../handlers';
import { CANDIDATES, FAST_API, FAST_LLM, NOW } from './helpers';

export type Call = <T>(spec: string, body?: unknown) => Promise<T>;

/** 지연 0·무작위 오류 0 인 Mock API + 메모리 저장소. 시나리오 규칙(A6)만 결정적으로 적용된다. */
export function setup(scenario: Scenario = 'normal', seed = 42, candidates: ProjectCandidate[] = CANDIDATES) {
  const store = createMemoryStore();
  const api = createMockApi({ seed, scenario, store, ...FAST_API });
  registerAgentOffice(api, { llm: createAgentOfficeLLM(seed, FAST_LLM), candidates, now: () => NOW });
  const call: Call = <T>(spec: string, body?: unknown) => callApi<T>(api, spec, body);
  return { api, store, call };
}

export const turnPath = (sessionId: string, turnId: string): string => `${API}/sessions/${sessionId}/turns/${turnId}`;

/** 화면의 useRun 과 같은 순서(시작 → 단계별 최대 2회 시도 → 마무리)를 JobRunner 없이 재현한다. */
export async function runAll(call: Call, base: string, plan: PlanStep[]): Promise<RunRecord> {
  const started = await call<RunRecord>(`POST ${base}/run`);
  for (const step of plan.filter((p) => !p.skipped)) {
    let done = false;
    for (let attempt = 1; attempt <= MAX_STEP_RETRIES + 1 && !done; attempt++) {
      try {
        await call(`POST ${base}/steps/${step.id}`, { runSeq: started.runSeq, attempt });
        done = true;
      } catch (e) {
        if (errorCode(e) !== 'SIMULATED_TOOL_ERROR') throw e;
      }
    }
    if (!done) break;
  }
  return call<RunRecord>(`POST ${base}/finish`, { runSeq: started.runSeq });
}
