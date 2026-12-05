import { describe, expect, it } from 'vitest';
import { findExact, findTerms, loadDenylist } from '@security/scanner/denylist';
import { applyScenario, type Scenario } from '@synthetic/scenarios';
import { addDays, generateWorld } from '@synthetic/world';
import { diffSnapshots, JOB_IDS } from '../domain';
import {
  channelPool, dailyRanking, displayVariant, externalChannels, initialState, ourCatalog, seededRuns, syntheticRun, VARIANTS,
} from '../generator';
import { matchToCatalog, tokenSimilarity } from '../match';

const world = (seed = 42, scenario: Scenario = 'normal') => applyScenario(generateWorld({ seed }), scenario);
const END = '2026-06-30';

describe('외부 채널과 이름 변형', () => {
  it('외부 채널은 우리 채널을 뺀 3개', () => {
    expect(externalChannels(world())).toEqual([
      { id: 'mkt-2', name: 'Vela Hub (Demo)' },
      { id: 'mkt-3', name: 'Lattice Stream (Demo)' },
      { id: 'mkt-4', name: 'Quartz Shelf (Demo)' },
    ]);
  });
  it('이름 변형 5가지는 모두 원래 이름과 취급 기준 이상으로 닮았다', () => {
    const names = VARIANTS.map((v) => displayVariant('Project Tide 12', v));
    expect(names).toEqual(['Project Tide 12', 'PROJECT TIDE 12', 'Project Tide12', 'Tide 12 (Project)', 'Project Tide 12 Plus']);
    for (const n of names) expect(tokenSimilarity('Project Tide 12', n)).toBeGreaterThanOrEqual(0.8);
  });
});

describe('channelPool', () => {
  it('채널에 등록된 우리 콘텐츠 + 닮은 이름 4개 + 외부 전용 140개, id 는 소문자이고 겹치지 않는다', () => {
    const w = world();
    const pool = channelPool(w, 'mkt-2');
    const listed = w.titles.filter((t) => t.marketIds.includes('mkt-2')).map((t) => t.id);
    expect(pool.filter((i) => i.titleId !== null).map((i) => i.id)).toEqual(listed);
    expect(pool.filter((i) => i.id.startsWith('look-'))).toHaveLength(4);
    expect(pool.filter((i) => i.id.startsWith('ext-'))).toHaveLength(140);
    expect(pool.every((i) => /^[a-z0-9-]+$/.test(i.id))).toBe(true);
    expect(new Set(pool.map((i) => i.id)).size).toBe(pool.length);
  });
  it('판정: 우리 콘텐츠는 취급(자기 자신과 매칭), 닮은 이름은 확인 필요, 외부 전용은 미취급', () => {
    const w = world();
    const catalog = ourCatalog(w);
    for (const ch of externalChannels(w)) {
      for (const item of channelPool(w, ch.id)) {
        const m = matchToCatalog(item.name, catalog);
        const expected = item.titleId ? 'carried' : item.id.startsWith('look-') ? 'review' : 'not-carried';
        expect(m.judgement, `${ch.id} ${item.name}`).toBe(expected);
        if (item.titleId) expect(m.matchId).toBe(item.titleId);
      }
    }
  });
  it('채널 안의 항목 이름은 겹치지 않는다(닮은 이름끼리도, seed 1~40 × 정상·오류)', () => {
    const dupes: string[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      for (const scenario of ['normal', 'error'] as const) {
        const w = world(seed, scenario);
        for (const ch of externalChannels(w)) {
          const names = channelPool(w, ch.id).filter((i) => i.titleId === null).map((i) => i.name);
          if (new Set(names).size !== names.length) dupes.push(`${seed}:${scenario}:${ch.id}`);
        }
      }
    }
    expect(dupes).toEqual([]);
  });
  it('빈 시나리오는 항목이 없고 채널 목록만 있다', () => {
    expect(channelPool(world(42, 'empty'), 'mkt-2')).toEqual([]);
    expect(externalChannels(world(42, 'empty'))).toHaveLength(3);
  });
});

describe('dailyRanking', () => {
  it('결정적이고 시드마다 다르다', () => {
    expect(dailyRanking(world(), 'mkt-2', END)).toEqual(dailyRanking(world(), 'mkt-2', END));
    expect(dailyRanking(world(7), 'mkt-2', END).map((r) => r.name)).not.toEqual(dailyRanking(world(), 'mkt-2', END).map((r) => r.name));
  });
  it('상위 100, 순위 1..100, 공개 전·종료 뒤 콘텐츠와 다른 채널 콘텐츠는 없다', () => {
    const w = world();
    for (const ch of externalChannels(w)) {
      const rows = dailyRanking(w, ch.id, END);
      expect(rows).toHaveLength(100);
      expect(rows.map((r) => r.rank)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
      expect(new Set(rows.map((r) => r.itemId)).size).toBe(100);
      for (const r of rows.filter((x) => x.itemId.startsWith('ttl-'))) {
        const t = w.titles.find((x) => x.id === r.itemId)!;
        expect(t.marketIds).toContain(ch.id);
        expect(t.releaseDate <= END).toBe(true);
        expect(t.closeDate === null || END <= t.closeDate).toBe(true);
      }
    }
  });
  it('날마다 순위가 바뀌어 신규 진입이 생긴다(시드 1~5 각각, 최근 13일 × 세 채널 합계)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const w = world(seed);
      let entries = 0;
      for (const ch of externalChannels(w)) {
        for (let back = 12; back >= 0; back--) {
          const d = addDays(END, -back);
          entries += diffSnapshots(dailyRanking(w, ch.id, addDays(d, -1)), dailyRanking(w, ch.id, d)).newEntries.length;
        }
      }
      expect(entries, `seed ${seed}`).toBeGreaterThan(0);
    }
  });
  it('빈 시나리오는 빈 순위', () => {
    expect(dailyRanking(world(42, 'empty'), 'mkt-2', END)).toEqual([]);
  });
});

describe('seededRuns·initialState', () => {
  it('syntheticRun 은 JobRunner + 가상 시계와 같은 시각을 남긴다', () => {
    const run = syntheticRun('rank-collect', '2026-06-28', [false, true]);
    expect(run).toMatchObject({
      id: 'rank-collect-2026-06-28-seed',
      jobId: 'rank-collect',
      label: '2026-06-28',
      status: 'success',
      createdAt: '2026-06-28T08:00:00.000Z',
      finishedAt: '2026-06-28T08:01:10.000Z',
    });
    expect(run.attempts.map((a) => [a.startedAt.slice(11, 19), a.finishedAt.slice(11, 19), a.ok, a.error])).toEqual([
      ['08:00:00', '08:00:20', false, 'SOURCE_TIMEOUT'],
      ['08:00:50', '08:01:10', true, undefined],
    ]);
  });
  it('정상: 최근 13일 모두 성공, 카탈로그는 오늘 07:00 회차까지, 최신순', () => {
    const runs = seededRuns(world());
    expect(runs['rank-collect']).toHaveLength(13);
    expect(runs['catalog-sync']).toHaveLength(14);
    expect(runs['report-build']).toHaveLength(13);
    expect(runs['rank-collect'][0].label).toBe('2026-06-29');
    expect(runs['catalog-sync'][0].label).toBe(END);
    expect(JOB_IDS.every((j) => runs[j].every((r) => r.status === 'success'))).toBe(true);
  });
  it('오류: 6/25 수집 전 시도 실패, 6/27 수집 누락, 카탈로그는 6/26 뒤로 기록 없음', () => {
    const runs = seededRuns(world(42, 'error'));
    const collect = Object.fromEntries(runs['rank-collect'].map((r) => [r.label, r]));
    expect(collect['2026-06-25'].status).toBe('failed');
    expect(collect['2026-06-25'].attempts).toHaveLength(3);
    expect(collect['2026-06-27']).toBeUndefined();
    expect(collect['2026-06-28'].attempts.map((a) => a.ok)).toEqual([false, true]);
    expect(runs['catalog-sync'][0].label).toBe('2026-06-26');
    expect(runs['report-build'].map((r) => r.label)).not.toContain('2026-06-27');
  });
  it('initialState: 수집일·리포트·가상 시각·감시 시작일, 시나리오별', () => {
    const s = initialState(world());
    expect(s).toMatchObject({ seed: 42, scenario: 'normal', today: END, clock: '2026-06-30T08:00:00.000Z', watchlist: [] });
    expect(s.collected).toHaveLength(13);
    expect(s.collected.at(-1)).toBe('2026-06-29');
    expect(s.reports['2026-06-29']).toBe('2026-06-29T08:30:20.000Z');
    expect(s.since).toEqual({ 'catalog-sync': '2026-06-17', 'rank-collect': '2026-06-17', 'report-build': '2026-06-17' });
    const e = initialState(world(42, 'error'));
    expect(e.collected).toHaveLength(11);
    expect(e.collected).not.toContain('2026-06-25');
    expect(e.collected).not.toContain('2026-06-27');
    const empty = initialState(world(42, 'empty'));
    expect(empty.collected).toEqual([]);
    expect(empty.since).toEqual({ 'catalog-sync': null, 'rank-collect': null, 'report-build': null });
    expect(seededRuns(world(42, 'empty'))).toEqual({ 'catalog-sync': [], 'rank-collect': [], 'report-build': [] });
  });
});

const denylist = loadDenylist();
// 금칙어 목록이 없는 환경(공개 저장소 클론 등)에서는 건너뛴다. security-check 는 목록이 없으면 실패한다.
describe.skipIf(!denylist)('생성물 금칙어 검사', () => {
  it('seed 1~20 의 세 채널 항목 이름에 금칙어가 없다', () => {
    const hits: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const w = world(seed);
      for (const ch of externalChannels(w)) {
        for (const item of channelPool(w, ch.id)) {
          if (findTerms(item.name, denylist!).length > 0 || findExact(item.name, denylist!).length > 0) hits.push(`${seed}:${ch.id}:${item.id}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
