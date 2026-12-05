import { createRandom, hashSeed } from '@synthetic/prng';
import type { Scenario } from '@synthetic/scenarios';
import type { SendOutcome } from './domain';

// 모두 임의 비율이며 실제 발송 통계와 무관하다.
export const HARD_BOUNCE_RATE: Record<Scenario, number> = { normal: 0.06, error: 0.3, empty: 0.06 };
/** 정상·빈 시나리오에서 1차 시도만 일시 반송되는 구간의 폭. */
export const SOFT_BOUNCE_RATE = 0.1;
export const REPLY_RATE = 0.35;

const roll = (seed: number, label: string): number => createRandom(hashSeed(seed, label)).next();

/**
 * 결정적 발송 결과. 같은 (seed, 후보, 주소) 는 늘 같은 난수를 쓴다. 주소를 난수 라벨에 넣어, 반송된 주소를 고치면
 * 새 결과를 뽑는다(같은 후보가 고친 주소로도 영원히 영구 반송되지 않게).
 * 영구 반송은 시도와 무관, 일시 반송은 1차 시도에서만. 오류 시나리오는 영구 반송이 아니면 1차 시도가 모두 일시 반송.
 */
export function sendOutcome(seed: number, scenario: Scenario, leadId: string, email: string, attempt: number): SendOutcome {
  const r = roll(seed, `po-send:${leadId}:${email.toLowerCase()}`);
  if (r < HARD_BOUNCE_RATE[scenario]) return 'hard-bounce';
  if (attempt > 1) return 'delivered';
  if (scenario === 'error') return 'soft-bounce';
  return r < HARD_BOUNCE_RATE[scenario] + SOFT_BOUNCE_RATE ? 'soft-bounce' : 'delivered';
}

export function willReply(seed: number, leadId: string): boolean {
  return roll(seed, `po-reply:${leadId}`) < REPLY_RATE;
}

/** 오류 시나리오: 모든 실행의 1차 시도 실패, 3번째 실행마다 모든 시도 실패. */
export function queueShouldFail(scenario: Scenario, runIndex: number, attempt: number): boolean {
  return scenario === 'error' && (attempt === 1 || runIndex % 3 === 0);
}
