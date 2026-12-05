import { callApi } from '@shared/demo-kit/callApi';
import { createMockApi } from '@shared/mock-api/router';
import { createMemoryStore } from '@shared/mock-api/store';
import type { Scenario } from '@synthetic/scenarios';
import { registerRevenueAnalytics } from '../handlers';
import { FAST_API, NOW } from './helpers';

/** 지연 0·무작위 오류 0 인 Mock API + 메모리 저장소. 시나리오 규칙만 결정적으로 적용된다. */
export function setup(scenario: Scenario = 'normal', seed = 42) {
  const store = createMemoryStore();
  const api = createMockApi({ seed, scenario, store, ...FAST_API });
  registerRevenueAnalytics(api, { now: () => NOW });
  const call = <T>(spec: string, body?: unknown) => callApi<T>(api, spec, body);
  return { api, store, call };
}
