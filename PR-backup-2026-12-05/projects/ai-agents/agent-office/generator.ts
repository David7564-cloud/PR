import { createRandom, hashSeed } from '@synthetic/prng';
import { contentName, studioName } from '@synthetic/names';
import type { Scenario, ScenarioWorld } from '@synthetic/scenarios';
import { ROLES, SAMPLE_KEYS, type Agent, type AoState, type SampleInstruction } from './domain';

/** 헷갈리기 쉬운 I·O 를 뺀 대문자. 에이전트 표시 이름은 "역할 + 한 글자"(예: 분석 K). */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split('');

/** 시드 → 역할 에이전트 4명(글자·자리·스프라이트 색). */
export function buildRoster(seed: number): Agent[] {
  const rng = createRandom(hashSeed(seed, 'ao-roster'));
  const letters = rng.shuffle(LETTERS).slice(0, ROLES.length);
  const desks = rng.shuffle(ROLES.map((_, i) => i));
  return ROLES.map((role, i) => ({ id: `agent-${role}`, role, letter: letters[i], desk: desks[i], palette: rng.int(0, 3) }));
}

/** 예시 지시. 문장은 i18n(`agentOffice.samples.*`)에 있고, 여기서는 합성 세계의 이름만 채운다. */
export function sampleInstructions(world: ScenarioWorld): SampleInstruction[] {
  const rng = createRandom(hashSeed(world.seed, 'ao-samples'));
  const title = world.titles.length > 0 ? rng.pick(world.titles).name : contentName(rng, new Set());
  const partner = world.partners.length > 0 ? rng.pick(world.partners).name : studioName(rng, new Set());
  return SAMPLE_KEYS.map((key): SampleInstruction => ({ key, vars: key === 'schedule' ? { title } : key === 'revenue' ? { partner } : {} }));
}

export function initialState(seed: number, scenario: Scenario): AoState {
  return { seed, scenario, seq: { session: 0, turn: 0, run: 0 }, sessions: [], firstLoadFailed: false };
}
