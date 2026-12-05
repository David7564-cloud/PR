import { describe, expect, it } from 'vitest';
import { findExact, findTerms, loadDenylist } from '@security/scanner/denylist';
import { createRandom } from '@synthetic/prng';
import { applyScenario, type Scenario, type ScenarioWorld } from '@synthetic/scenarios';
import { generateWorld } from '@synthetic/world';
import { isExampleEmail, type SourceCandidate } from '../domain';
import {
  CANDIDATE_KINDS, initialState, makeCandidate, makeExtraCandidate, nearMissName, POOL_SIZE, seedPool, variantName, VARIANT_FORMS,
  type CandidateKind,
} from '../generator';
import { classifyMatch, matchPartner, nameKey } from '../matching';

const world = (seed = 42, scenario: Scenario = 'normal') => applyScenario(generateWorld({ seed }), scenario);
const classify = (w: ScenarioWorld, c: SourceCandidate) =>
  classifyMatch(matchPartner({ name: c.name, email: c.contact?.email ?? null }, w.partners.map((p) => ({ name: p.name, email: p.email }))));

describe('이름 변형', () => {
  it('variantName 은 이름 키가 같고, nearMissName 은 끝자리 숫자만 다르다', () => {
    for (const form of VARIANT_FORMS) expect(nameKey(variantName('Studio Aster-07', form)), form).toBe('aster07');
    expect(variantName('Studio Aster-07', 'word-order')).toBe('Aster-07 Studio');
    expect(nearMissName('Studio Aster-07', new Set())).toBe('Studio Aster-08');
    expect(nearMissName('Studio Aster-09', new Set(['Studio Aster-00']))).toBe('Studio Aster-01');
    expect(nearMissName('Other Name', new Set())).toBeNull();
  });
});

describe('makeCandidate', () => {
  it('seed 1~20: 변형은 제외, 근접 이름은 확인 필요, 연락처 없음은 null, 새 후보는 example.com', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = world(seed);
      const rng = createRandom(seed);
      const used = new Set(w.partners.map((p) => p.name));
      const byKind = Object.fromEntries(CANDIDATE_KINDS.map((k, i) => [k, makeCandidate(w, rng, k, `cand-${i}`, used)])) as Record<
        CandidateKind,
        SourceCandidate
      >;
      expect(classify(w, byKind.variant), `seed ${seed}`).toBe('exclude');
      expect(classify(w, byKind['near-miss']), `seed ${seed}`).toBe('review');
      expect(byKind['no-contact'].contact).toBeNull();
      expect(isExampleEmail(byKind.new.contact!.email)).toBe(true);
      expect(w.partners.some((p) => p.name === byKind.new.name)).toBe(false);
    }
  });
});

describe('seedPool·initialState', () => {
  it('같은 시드 → 같은 풀, id 는 소문자 cand-NNN', () => {
    expect(seedPool(world())).toEqual(seedPool(world()));
    expect(seedPool(world()).every((c) => /^cand-\d{3}$/.test(c.id))).toBe(true);
  });
  it('정상 풀에는 제외·확인 필요·통과·연락처 없음 후보가 모두 있다', () => {
    const w = world();
    const pool = seedPool(w);
    expect(pool).toHaveLength(POOL_SIZE);
    const classes = pool.map((c) => classify(w, c));
    expect(classes).toContain('exclude');
    expect(classes).toContain('review');
    expect(classes).toContain('clear');
    expect(pool.some((c) => c.contact === null)).toBe(true);
    expect(pool.every((c) => c.contact === null || isExampleEmail(c.contact.email))).toBe(true);
  });
  it('오류 시나리오: 6건마다 다른 소스에서 온 중복 행', () => {
    const pool = seedPool(world(42, 'error'));
    const dups = pool.filter((c) => c.id.endsWith('-dup'));
    expect(dups).toHaveLength(POOL_SIZE / 6);
    for (const d of dups) {
      const orig = pool.find((c) => c.id === d.id.replace(/-dup$/, ''))!;
      expect(d.name).toBe(orig.name);
      expect(d.source).not.toBe(orig.source);
    }
  });
  it('빈 시나리오는 후보도 기존 파트너도 없다', () => {
    const s = initialState(world(42, 'empty'));
    expect(s.pool).toEqual([]);
    expect(s.partners).toEqual([]);
  });
  it('초기 상태: 오늘 = 세계 끝 날짜, dry-run 기본, 한도 5', () => {
    const w = world();
    const s = initialState(w);
    expect(s).toMatchObject({
      seed: 42, scenario: 'normal', today: w.endDate, leads: [], sends: [], consumed: [],
      settings: { dryRun: true, dailyCap: 5 }, seq: { approved: 0, added: 0 },
    });
    expect(s.partners).toHaveLength(w.partners.length);
  });
});

describe('중복 없는 풀(오류 시나리오의 의도된 중복만)', () => {
  it('seed 1~100 정상 풀: 같은 기존 파트너의 변형이 두 번 들어가지 않아 이름 키가 모두 다르다', () => {
    const bad: number[] = [];
    for (let seed = 1; seed <= 100; seed++) {
      const pool = seedPool(world(seed));
      if (new Set(pool.map((c) => nameKey(c.name))).size !== pool.length) bad.push(seed);
    }
    expect(bad).toEqual([]);
  });
  it('추가 후보(변형 포함)는 이미 쓴 이름·이미 변형된 파트너와 겹치지 않는다', () => {
    for (const seed of [1, 7, 42]) {
      const w = world(seed);
      const pool = seedPool(w);
      const used = new Set([...w.partners.map((p) => p.name), ...pool.map((c) => c.name)]);
      const keys = new Set(pool.map((c) => nameKey(c.name)));
      for (let n = 1; n <= 12; n++) {
        const before = new Set(keys);
        const x = makeExtraCandidate(w, n, used, keys);
        expect(before.has(nameKey(x.name)), `seed ${seed} extra ${n} ${x.name}`).toBe(false);
        expect(keys.has(nameKey(x.name))).toBe(true);
      }
    }
  });
});

describe('makeExtraCandidate', () => {
  it('파트너가 없으면 모두 새 이름, 4번째는 연락처 없음, id 는 extra-NNN', () => {
    const w = world(42, 'empty');
    const used = new Set<string>();
    const xs = [1, 2, 3, 4].map((n) => makeExtraCandidate(w, n, used));
    expect(xs.map((x) => x.id)).toEqual(['extra-001', 'extra-002', 'extra-003', 'extra-004']);
    expect(xs.every((x) => /^Studio [A-Z][a-z]+-\d{2}$/.test(x.name))).toBe(true);
    expect(xs.map((x) => x.contact === null)).toEqual([false, false, false, true]);
  });
  it('결정적', () => {
    const w = world(7);
    expect(makeExtraCandidate(w, 2, new Set())).toEqual(makeExtraCandidate(w, 2, new Set()));
  });
});

const denylist = loadDenylist();
// 금칙어 목록이 없는 환경(공개 저장소 클론 등)에서는 건너뛴다. security-check 는 목록이 없으면 실패한다.
describe.skipIf(!denylist)('생성물 금칙어 검사', () => {
  it('seed 1~20 × normal·error 의 후보 이름·주소에 금칙어가 없다', () => {
    const hits: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      for (const scenario of ['normal', 'error'] as const) {
        const w = world(seed, scenario);
        const used = new Set<string>();
        const strings = [...seedPool(w), ...[1, 2, 3, 4].map((n) => makeExtraCandidate(w, n, used))].flatMap((c) => [c.name, c.contact?.email ?? '']);
        if (strings.some((x) => findTerms(x, denylist!).length > 0 || findExact(x, denylist!).length > 0)) hits.push(`${seed}:${scenario}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
