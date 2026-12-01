import { describe, expect, it } from 'vitest';
import { findExact, findTerms, loadDenylist } from '@security/scanner/denylist';
import { applyScenario, type Scenario } from '@synthetic/scenarios';
import { generateWorld } from '@synthetic/world';
import { dueItems, isIsoDate, PRE_LAUNCH } from '../domain';
import { extractSchedule } from '../extract';
import { EXTRA_KINDS, heldOutTitleIds, initialState, makeExtraFeedItem, seedFeed, spreadAroundToday } from '../generator';

const NOW = '2026-07-01T09:00:00.000Z';
const world = (seed = 42, scenario: Scenario = 'normal') => applyScenario(generateWorld({ seed }), scenario);

describe('initialState', () => {
  it('같은 시드 → 같은 상태', () => {
    expect(initialState(world(), NOW)).toEqual(initialState(world(), NOW));
  });
  it('일부 콘텐츠는 보드에서 빼 두어(보류) 새 카드 후보가 되고, 나머지 소식은 중복 후보가 된다', () => {
    const w = world();
    const s = initialState(w, NOW);
    const held = heldOutTitleIds(w);
    const eventTitleIds = new Set(w.events.map((e) => e.titleId));
    expect(held.size).toBeGreaterThan(0);
    expect([...eventTitleIds].some((id) => !held.has(id))).toBe(true);
    const onBoard = new Set(s.cards.map((c) => c.title));
    for (const id of held) expect(onBoard.has(w.titles.find((t) => t.id === id)!.name)).toBe(false);
    expect(s.cards).toHaveLength(w.titles.length - held.size);
  });
  it('카드 id 는 소문자 card-NNN, 오늘 = 세계 끝 날짜, 시퀀스는 카드 수', () => {
    const w = world();
    const s = initialState(w, NOW);
    expect(s.cards.every((c) => /^card-\d{3}$/.test(c.id))).toBe(true);
    expect(s.today).toBe(w.endDate);
    expect(s.seq).toEqual({ card: s.cards.length, history: 0, added: 0 });
    expect(s).toMatchObject({ seed: 42, scenario: 'normal', inbox: [], history: [], firstLoadFailed: false });
  });
  it('정상 피드는 끝 날짜까지의 이벤트 그대로', () => {
    const w = world();
    const feed = seedFeed(w);
    expect(feed.map((f) => f.id)).toEqual(w.events.map((e) => e.id));
    expect(feed.every((f) => f.date <= w.endDate)).toBe(true);
  });
  it('오류 시나리오 피드에는 날짜 없음·날짜 형식 오류·중복 사본이 섞인다', () => {
    expect(world(42).events.length).toBeGreaterThanOrEqual(3);
    const feed = seedFeed(world(42, 'error'));
    expect(feed.some((f) => f.text.includes('날짜 미정'))).toBe(true);
    expect(feed.some((f) => /\d{4}-13-01/.test(f.text))).toBe(true);
    expect(feed.some((f) => f.id.endsWith('-copy'))).toBe(true);
    expect(feed.every((f) => /^[a-z0-9-]+$/.test(f.id))).toBe(true);
  });
  it('빈 시나리오는 카드·피드가 없다', () => {
    const s = initialState(world(42, 'empty'), NOW);
    expect(s.cards).toEqual([]);
    expect(s.feed).toEqual([]);
    expect(s.managers.length).toBeGreaterThan(0);
  });
});

describe('첫 화면 데이터 분포(카드 날짜를 오늘 주변으로 배치)', () => {
  it('seed 1~20: 마감 임박 3장 이상, 오늘이 속한 달에 카드가 있고, 날짜는 단계와 맞는다', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = world(seed);
      const s = initialState(w, NOW);
      const month = s.today.slice(0, 7);
      expect(dueItems(s.cards, s.today).length, `seed ${seed} due`).toBeGreaterThanOrEqual(3);
      expect(s.cards.some((c) => c.date.startsWith(`${month}-`)), `seed ${seed} month`).toBe(true);
      expect(s.cards.every((c) => isIsoDate(c.date))).toBe(true);
      // 공개 이후 단계는 오늘 이전, 공개 전 단계는 일부러 만든 지연 1장을 빼면 오늘 이후.
      expect(s.cards.filter((c) => !PRE_LAUNCH.includes(c.stage)).every((c) => c.date <= s.today), `seed ${seed} released`).toBe(true);
      expect(s.cards.filter((c) => PRE_LAUNCH.includes(c.stage) && c.date < s.today).length, `seed ${seed} overdue`).toBeLessThanOrEqual(1);
    }
  });
  it('spreadAroundToday 는 결정적이고 카드 id·제목은 그대로 둔다', () => {
    const w = world(7);
    const s = initialState(w, NOW);
    expect(spreadAroundToday(s.cards, 7, s.today)).toEqual(spreadAroundToday(s.cards, 7, s.today));
    expect(spreadAroundToday(s.cards, 7, s.today).map((c) => [c.id, c.title])).toEqual(s.cards.map((c) => [c.id, c.title]));
  });
});

describe('makeExtraFeedItem', () => {
  it('4가지 종류가 돌아가며 나오고 id 는 feed-NNN, 날짜는 오늘', () => {
    const w = world(42, 'empty');
    const items = [1, 2, 3, 4, 5].map((n) => makeExtraFeedItem(w, n, w.endDate));
    expect(EXTRA_KINDS).toEqual(['complete', 'no-date', 'multiple-dates', 'no-title']);
    expect(items.map((i) => i.id)).toEqual(['feed-001', 'feed-002', 'feed-003', 'feed-004', 'feed-005']);
    expect(items.every((i) => i.date === w.endDate)).toBe(true);
    expect(items.map((i) => extractSchedule(i.text))).toMatchObject([
      { ok: true, confidence: 0.9 },
      { ok: false, reason: 'no-date' },
      { ok: true, confidence: 0.55 },
      { ok: false, reason: 'no-title' },
      { ok: true, confidence: 0.9 },
    ]);
  });
  it('결정적', () => {
    const w = world(7);
    expect(makeExtraFeedItem(w, 3, w.endDate)).toEqual(makeExtraFeedItem(w, 3, w.endDate));
  });
});

const denylist = loadDenylist();
// 금칙어 목록이 없는 환경(공개 저장소 클론 등)에서는 건너뛴다. security-check 는 목록이 없으면 실패한다.
describe.skipIf(!denylist)('생성물 금칙어 검사', () => {
  it('seed 1~20 × normal·error 의 카드·피드·추가 소식에 금칙어가 없다', () => {
    const hits: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      for (const scenario of ['normal', 'error'] as const) {
        const w = world(seed, scenario);
        const s = initialState(w, NOW);
        const strings = [
          ...s.cards.flatMap((c) => [c.title, c.partner, c.owner]),
          ...s.feed.map((f) => f.text),
          ...[1, 2, 3, 4].map((n) => makeExtraFeedItem(w, n, w.endDate).text),
        ];
        if (strings.some((x) => findTerms(x, denylist!).length > 0 || findExact(x, denylist!).length > 0)) hits.push(`${seed}:${scenario}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
