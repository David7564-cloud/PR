import { createRandom, hashSeed } from './prng';
import type { DailyMetric, DemoWorld } from './world';

export const SCENARIOS = ['normal', 'error', 'empty'] as const;
export type Scenario = (typeof SCENARIOS)[number];
export type FaultKind = 'missing-day' | 'duplicate-row' | 'malformed-row';
export interface Fault { kind: FaultKind; titleId: string; marketId: string; date: string }
export interface ScenarioWorld extends DemoWorld { scenario: Scenario; faults: Fault[] }

export function isScenario(v: unknown): v is Scenario {
  return typeof v === 'string' && (SCENARIOS as readonly string[]).includes(v);
}

export function applyScenario(world: DemoWorld, scenario: Scenario): ScenarioWorld {
  if (scenario === 'normal') {
    // 배열을 얕게 복사해, 결과 배열을 바꿔도 원본 세계에 새지 않게 한다.
    return {
      ...world,
      scenario,
      faults: [],
      markets: [...world.markets],
      managers: [...world.managers],
      partners: [...world.partners],
      titles: [...world.titles],
      metrics: [...world.metrics],
      campaigns: [...world.campaigns],
      events: [...world.events],
    };
  }
  if (scenario === 'empty') {
    return { ...world, scenario, faults: [], partners: [], titles: [], metrics: [], campaigns: [], events: [] };
  }
  const rng = createRandom(hashSeed(world.seed, 'scenario-error'));
  const faults: Fault[] = [];
  const metrics: DailyMetric[] = [];
  for (const m of world.metrics) {
    const ref = { titleId: m.titleId, marketId: m.marketId, date: m.date };
    const roll = rng.next();
    if (roll < 0.03) {
      faults.push({ kind: 'missing-day', ...ref });
    } else if (roll < 0.05) {
      metrics.push(m, { ...m });
      faults.push({ kind: 'duplicate-row', ...ref });
    } else if (roll < 0.06) {
      metrics.push({ ...m, revenue: Number.NaN });
      faults.push({ kind: 'malformed-row', ...ref });
    } else {
      metrics.push(m);
    }
  }
  return { ...world, scenario, faults, metrics };
}
