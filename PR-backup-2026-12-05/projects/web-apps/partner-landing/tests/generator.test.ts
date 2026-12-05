import { describe, expect, it } from 'vitest';
import { findExact, findTerms, loadDenylist } from '@security/scanner/denylist';
import { STUDIO_WORDS } from '@synthetic/names';
import { applyScenario, type Scenario } from '@synthetic/scenarios';
import { generateWorld } from '@synthetic/world';
import { LANDING_LANGS } from '../content';
import { aggregateStats, isReferralCode, STATS_DAYS } from '../domain';
import { appendTraffic, initialState, makeTrafficBatch, managerProfile, TRAFFIC_RANGE } from '../generator';

const NOW = '2026-07-01T09:00:00.000Z';
const world = (seed = 42, scenario: Scenario = 'normal') => applyScenario(generateWorld({ seed }), scenario);

describe('initialState', () => {
  it('같은 시드 → 같은 상태', () => {
    expect(initialState(world(), NOW)).toEqual(initialState(world(), NOW));
  });
  it('세계의 담당자마다 소문자 추천 코드, 오늘 = 세계 끝 날짜', () => {
    const w = world();
    const s = initialState(w, NOW);
    expect(s.managers.map((m) => m.name)).toEqual(w.managers.map((m) => m.name));
    expect(s.managers[0].code).toBe('demo-manager-a-01');
    expect(s.managers.every((m) => isReferralCode(m.code))).toBe(true);
    expect(s.today).toBe(w.endDate);
    expect(s).toMatchObject({ seed: 42, scenario: 'normal', statsFailedOnce: false, submitFailedOnce: false });
  });
  it('정상 시나리오는 가상 트래픽 1묶음으로 시작, id 는 소문자 순번', () => {
    const s = initialState(world(), NOW);
    expect(s.visits.length).toBeGreaterThanOrEqual(TRAFFIC_RANGE[0]);
    expect(s.visits.length).toBeLessThanOrEqual(TRAFFIC_RANGE[1]);
    expect(s.visits[0].id).toBe('visit-0001');
    expect(s.visits.every((v) => /^visit-\d{4}$/.test(v.id) && v.origin === 'synthetic')).toBe(true);
    expect(s.applications.every((a) => /^app-\d{4}$/.test(a.id) && a.email.endsWith('@example.com'))).toBe(true);
    expect(s.seq).toEqual({ manager: s.managers.length, visit: s.visits.length, application: s.applications.length, traffic: 1 });
  });
  it('빈 시나리오는 담당자·방문·신청이 없다', () => {
    const s = initialState(world(42, 'empty'), NOW);
    expect([s.managers, s.visits, s.applications]).toEqual([[], [], []]);
    expect(s.seq.traffic).toBe(0);
  });
});

describe('makeTrafficBatch', () => {
  const w = world();
  const managers = initialState(w, NOW).managers;
  it('결정적이고, 묶음 번호가 다르면 결과도 다르다', () => {
    expect(makeTrafficBatch(42, 3, managers, w.endDate)).toEqual(makeTrafficBatch(42, 3, managers, w.endDate));
    expect(makeTrafficBatch(42, 3, managers, w.endDate)).not.toEqual(makeTrafficBatch(42, 4, managers, w.endDate));
  });
  it('날짜는 통계 기간 안, 코드는 등록된 담당자, 언어는 네 가지 중 하나, 신청은 방문과 같은 날·코드', () => {
    const t = makeTrafficBatch(7, 1, managers, w.endDate);
    const codes = new Set(managers.map((m) => m.code));
    const first = '2026-06-17';
    for (const v of t.visits) {
      expect(v.date >= first && v.date <= w.endDate).toBe(true);
      expect(codes.has(v.ref)).toBe(true);
      expect(LANDING_LANGS).toContain(v.lang);
    }
    for (const a of t.applications) {
      expect(t.visits.some((v) => v.date === a.date && v.ref === a.ref && v.lang === a.lang)).toBe(true);
    }
    expect(STATS_DAYS).toBe(14);
  });
  it('담당자가 없으면 빈 묶음', () => {
    expect(makeTrafficBatch(42, 0, [], w.endDate)).toEqual({ visits: [], applications: [] });
  });
  it('담당자 프로필은 가중치 1~5, 전환 5~14%', () => {
    for (const m of managers) {
      const p = managerProfile(42, m.code);
      expect(p.weight).toBeGreaterThanOrEqual(1);
      expect(p.weight).toBeLessThanOrEqual(5);
      expect(p.conversion).toBeGreaterThanOrEqual(0.05);
      expect(p.conversion).toBeLessThanOrEqual(0.14 + 1e-9);
    }
  });
});

describe('appendTraffic', () => {
  it('순번을 이어 붙이고 묶음 번호를 올린다', () => {
    const s = initialState(world(), NOW);
    const before = s.visits.length;
    const r = appendTraffic(s);
    expect(r.batch).toBe(1);
    expect(s.visits).toHaveLength(before + r.visits);
    expect(s.visits[before].id).toBe(`visit-${String(before + 1).padStart(4, '0')}`);
    expect(s.seq.traffic).toBe(2);
  });
});

const denylist = loadDenylist();
// 금칙어 목록이 없는 환경(공개 저장소 클론 등)에서는 건너뛴다. security-check 는 목록이 없으면 실패한다.
describe.skipIf(!denylist)('생성물 금칙어 검사', () => {
  it('seed 1~20 의 담당자·추천 코드·가상 신청에 금칙어가 없다', () => {
    const hits: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const s = initialState(world(seed), NOW);
      appendTraffic(s);
      const strings = [...s.managers.flatMap((m) => [m.name, m.code]), ...s.applications.flatMap((a) => [a.company, a.contact, a.email])];
      if (strings.some((x) => findTerms(x, denylist!).length > 0 || findExact(x, denylist!).length > 0)) hits.push(String(seed));
    }
    expect(hits).toEqual([]);
  });
});

describe('고유성(추가)', () => {
  it('seed 1~40 × 시나리오: 추천 코드·방문 id·신청 id·회사 이름·메일·담당자 이름이 한 상태 안에서 겹치지 않는다', () => {
    const dupes: string[] = [];
    const unique = (xs: readonly string[]) => new Set(xs).size === xs.length;
    for (let seed = 1; seed <= 40; seed++) {
      for (const scenario of ['normal', 'error', 'empty'] as const) {
        const s = initialState(world(seed, scenario), NOW);
        for (let i = 0; i < 6; i++) appendTraffic(s);
        const checks: [string, string[]][] = [
          ['code', s.managers.map((m) => m.code)],
          ['visit', s.visits.map((v) => v.id)],
          ['app', s.applications.map((a) => a.id)],
          ['company', s.applications.map((a) => a.company)],
          ['email', s.applications.map((a) => a.email)],
          ['contact', s.applications.map((a) => a.contact)],
        ];
        for (const [label, xs] of checks) if (!unique(xs)) dupes.push(`${seed}/${scenario}/${label}`);
      }
    }
    expect(dupes).toEqual([]);
  });
  it('이미 쓴 회사 이름은 다음 묶음에서 다시 고르지 않고, 이름 풀이 거의 찼어도 실패하지 않는다', () => {
    const w = world();
    const managers = initialState(w, NOW).managers;
    const first = makeTrafficBatch(42, 1, managers, w.endDate);
    const taken = new Set(first.applications.map((a) => a.company));
    const second = makeTrafficBatch(42, 1, managers, w.endDate, { taken });
    expect(second.applications.some((a) => taken.has(a.company))).toBe(false);
    const full = new Set<string>();
    for (const word of STUDIO_WORDS) for (let n = 1; n <= 99; n++) full.add(`Studio ${word}-${String(n).padStart(2, '0')}`);
    expect(() => makeTrafficBatch(42, 1, managers, w.endDate, { taken: full })).not.toThrow();
  });
  it('신청 담당자 이름은 상태 전체 순번을 이어 간다', () => {
    const s = initialState(world(), NOW);
    for (let i = 0; i < 4; i++) appendTraffic(s);
    expect(s.applications.map((a) => a.contact)).toEqual(s.applications.map((_, i) => `Demo Contact ${String(i + 1).padStart(2, '0')}`));
  });
});

describe('가상 신청의 방문 연결(검토 반영)', () => {
  it('seed 1~40 × 시나리오: 가상 신청마다 같은 코드·날짜·언어의 서로 다른 방문이 연결되고, 전환율은 100% 를 넘지 않는다', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      for (const scenario of ['normal', 'error', 'empty'] as const) {
        const s = initialState(world(seed, scenario), NOW);
        for (let i = 0; i < 6; i++) appendTraffic(s);
        const byId = new Map(s.visits.map((v) => [v.id, v]));
        const linked = s.applications.map((a) => a.visitId);
        const ok =
          s.applications.every((a) => {
            const v = a.visitId ? byId.get(a.visitId) : undefined;
            return v !== undefined && v.ref === a.ref && v.date === a.date && v.lang === a.lang;
          }) && new Set(linked).size === linked.length;
        const st = aggregateStats(s);
        const rates = [st.totals, ...st.byManager, ...st.byLang].map((r) => r.rate);
        if (!ok || rates.some((r) => r !== null && r > 1)) bad.push(`${seed}/${scenario}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
