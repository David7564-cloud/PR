import { describe, expect, it } from 'vitest';
import { findExact, findTerms, loadDenylist } from '@security/scanner/denylist';
import { applyScenario, type Scenario } from '@synthetic/scenarios';
import { generateWorld } from '@synthetic/world';
import { ROLES, SAMPLE_KEYS } from '../domain';
import { buildRoster, initialState, sampleInstructions } from '../generator';

const world = (seed = 42, scenario: Scenario = 'normal') => applyScenario(generateWorld({ seed }), scenario);

describe('buildRoster', () => {
  it('역할 4명: 결정적, 소문자 id, 서로 다른 대문자 한 글자, 자리는 0~3 순열, 색 0~3', () => {
    const r = buildRoster(42);
    expect(r).toEqual(buildRoster(42));
    expect(r.map((a) => [a.id, a.role])).toEqual(ROLES.map((role) => [`agent-${role}`, role]));
    expect(r.every((a) => /^[A-Z]$/.test(a.letter))).toBe(true);
    expect(new Set(r.map((a) => a.letter)).size).toBe(4);
    expect(r.map((a) => a.desk).sort()).toEqual([0, 1, 2, 3]);
    expect(r.every((a) => a.palette >= 0 && a.palette <= 3)).toBe(true);
  });
  it('시드가 바뀌면 명단(글자·자리·색)도 바뀐다', () => {
    const rosters = Array.from({ length: 10 }, (_, i) => JSON.stringify(buildRoster(i + 1)));
    expect(new Set(rosters).size).toBeGreaterThan(1);
  });
});

describe('sampleInstructions', () => {
  it('예시 7개, 일정 예시는 세계의 콘텐츠 이름, 매출 예시는 파트너 이름을 쓴다', () => {
    const w = world();
    const samples = sampleInstructions(w);
    expect(samples.map((s) => s.key)).toEqual([...SAMPLE_KEYS]);
    expect(w.titles.map((t) => t.name)).toContain(samples[0].vars.title);
    expect(w.partners.map((p) => p.name)).toContain(samples[1].vars.partner);
    expect(samples.slice(2).every((s) => Object.keys(s.vars).length === 0)).toBe(true);
    expect(sampleInstructions(world())).toEqual(samples);
  });
  it('빈 세계에서는 생성기 이름으로 채운다', () => {
    const samples = sampleInstructions(world(42, 'empty'));
    expect(samples[0].vars.title).toMatch(/^Project /);
    expect(samples[1].vars.partner).toMatch(/^Studio /);
  });
});

describe('initialState', () => {
  it('빈 세션과 0 순번', () => {
    expect(initialState(7, 'error')).toEqual({ seed: 7, scenario: 'error', seq: { session: 0, turn: 0, run: 0 }, sessions: [], firstLoadFailed: false });
  });
});

const denylist = loadDenylist();
// 금칙어 목록이 없는 환경(공개 저장소 클론 등)에서는 건너뛴다. security-check 는 목록이 없으면 실패한다.
describe.skipIf(!denylist)('생성물 금칙어 검사', () => {
  it('seed 1~20 × normal·empty 의 예시 지시 값에 금칙어가 없다', () => {
    const hits: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      for (const scenario of ['normal', 'empty'] as const) {
        const strings = sampleInstructions(world(seed, scenario)).flatMap((s) => Object.values(s.vars));
        if (strings.some((x) => findTerms(x, denylist!).length > 0 || findExact(x, denylist!).length > 0)) hits.push(`${seed}:${scenario}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
