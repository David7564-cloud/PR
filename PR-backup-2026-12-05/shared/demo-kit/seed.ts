import { isScenario, type Scenario } from '@synthetic/scenarios';

/** URL 에 시드가 없을 때 쓰는 기본 시드. */
export const DEFAULT_SEED = 42;
/** mulberry32 시드 범위(32비트 부호 없는 정수)의 최댓값. */
export const MAX_SEED = 0xffffffff;

/** `?seed=<n>` 값. 0 이상 MAX_SEED 이하의 10진 정수만 받고, 나머지는 fallback. */
export function parseSeed(raw: string | null | undefined, fallback: number = DEFAULT_SEED): number {
  if (raw == null || !/^\d{1,10}$/.test(raw)) return fallback;
  const n = Number(raw);
  return n <= MAX_SEED ? n : fallback;
}

/** `?scenario=` 값. 알 수 없는 값이면 normal. */
export function parseScenario(raw: string | null | undefined): Scenario {
  return isScenario(raw) ? raw : 'normal';
}
