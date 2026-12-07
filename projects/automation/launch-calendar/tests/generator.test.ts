import { describe, expect, it } from 'vitest';
import { launchWorld } from '@synthetic/launch-world';
import { SCENARIOS } from '@synthetic/scenarios';
import { checkDateOrder, EDITABLE, STATE_VERSION, validateCardPatch, valueText } from '../domain';
import { extractSchedule } from '../extract';
import { cardsFromWorld, clockOf, DEFAULT_FIELDS, EXTRA_KINDS, initialState, makeExtraFeedItem, seedHistory } from '../generator';
import { worldFor } from '../state';

describe('initialState', () => {
  it('세계의 카드 40장을 card-001 부터 만들고 파트너 국가·담당 이름을 채운다', () => {
    const s = initialState(launchWorld(42, 'normal'));
    expect(s.version).toBe(STATE_VERSION);
    expect(s.cards).toHaveLength(40);
    expect(s.cards[0].id).toBe('card-001');
    expect(s.cards[39].id).toBe('card-040');
    for (const c of s.cards) {
      expect(s.partners.find((p) => p.name === c.partner)?.country).toBe(c.country);
      if (c.owner) expect(s.managers).toContain(c.owner);
      expect(c.updatedAt).toBe('2026-06-30T09:00:00.000Z');
    }
    expect(s.fields).toEqual(DEFAULT_FIELDS);
    expect(s.cards.some((c) => c.custom['fld-001'])).toBe(true);
    expect(s.feed).toHaveLength(24);
    expect(s.feed[0]).not.toHaveProperty('contentId');
    expect(s.actor).toBe(s.managers[0]);
    expect(s.clock).toBe('2026-06-30T09:00:00.000Z');
    expect(s.seq).toMatchObject({ card: 40, history: s.history.length, added: 0, field: DEFAULT_FIELDS.length });
    expect(s.runs).toHaveLength(20);
    expect(s.seq.run).toBe(20);
  });
  it('같은 시드는 같은 상태', () => {
    expect(initialState(launchWorld(5, 'normal'))).toEqual(initialState(launchWorld(5, 'normal')));
  });
  it('빈 시나리오: 카드·이력·피드 없음, 기본 필드와 담당자는 있다', () => {
    const s = initialState(launchWorld(42, 'empty'));
    expect(s.cards).toEqual([]);
    expect(s.history).toEqual([]);
    expect(s.feed).toEqual([]);
    expect(s.fields).toEqual(DEFAULT_FIELDS);
    expect(s.managers).toHaveLength(4);
  });
});

describe('seedHistory', () => {
  it('카드마다 0~4건, 바꾼 사람은 가상 담당자, 바뀐 뒤 값은 지금 카드 값', () => {
    const w = launchWorld(42, 'normal');
    const cards = cardsFromWorld(w);
    const h = seedHistory(w, cards);
    expect(h.length).toBeGreaterThan(0);
    const per = new Map<string, number>();
    for (const e of h) {
      per.set(e.cardId, (per.get(e.cardId) ?? 0) + 1);
      const card = cards.find((c) => c.id === e.cardId)!;
      expect(e).toMatchObject({ action: 'update', cardTitle: card.title });
      expect(w.managers.map((m) => m.name)).toContain(e.by);
      expect(e.changes).toHaveLength(1);
      expect(e.changes[0].to).toBe(valueText(card, e.changes[0].field));
      expect(e.changes[0].from).not.toBe(e.changes[0].to);
      expect(e.at <= '2026-06-30T09:00:00.000Z').toBe(true);
    }
    for (const n of per.values()) expect(n).toBeLessThanOrEqual(4);
    expect(h.map((e) => e.id)).toEqual(h.map((_, i) => `hist-${String(i + 1).padStart(3, '0')}`));
    for (let i = 1; i < h.length; i++) expect(h[i - 1].at <= h[i].at).toBe(true);
  });
  it('협업 상태 변경 이력의 시각은 그 카드의 상태 시작일(오전 9시 UTC)', () => {
    for (const seed of [1, 42, 99]) {
      const w = launchWorld(seed, 'normal');
      const cards = cardsFromWorld(w);
      const collab = seedHistory(w, cards).filter((e) => e.changes[0].field === 'collab');
      expect(collab.length).toBeGreaterThan(0);
      for (const e of collab) expect(e.at, e.cardId).toBe(clockOf(cards.find((c) => c.id === e.cardId)!.statusSince));
    }
  });
});

describe('데이터 추가 소식', () => {
  const world = worldFor(42, 'normal');
  it('종류를 차례로 돌고, id 는 feed-add-NNN, 날짜는 오늘', () => {
    const items = [1, 2, 3, 4, 5].map((n) => makeExtraFeedItem(world, n, '2026-06-30'));
    expect(items.map((i) => i.id)).toEqual(['feed-add-001', 'feed-add-002', 'feed-add-003', 'feed-add-004', 'feed-add-005']);
    expect(items.map((i) => i.source)).toEqual(['store', 'news', 'news', 'meeting', 'store']);
    expect(items.every((i) => i.date === '2026-06-30')).toBe(true);
    expect(EXTRA_KINDS).toHaveLength(4);
    expect(makeExtraFeedItem(world, 1, '2026-06-30')).toEqual(items[0]);
  });
  it('스토어 소식은 상품 ID·링크까지, 실패 사례는 날짜 없음·제목 없음으로 추출된다', () => {
    const [store, news, noDate, noTitle] = [1, 2, 3, 4].map((n) => extractSchedule(makeExtraFeedItem(world, n, '2026-06-30').text));
    expect(store).toMatchObject({ ok: true, productId: 'pid-9501' });
    expect(store.ok && store.link?.startsWith('vstore/')).toBe(true);
    expect(news.ok).toBe(true);
    expect(noDate).toMatchObject({ ok: false, reason: 'no-date' });
    expect(noTitle).toMatchObject({ ok: false, reason: 'no-title' });
  });
  it('빈 시나리오(파트너 없음)에서도 만든다', () => {
    expect(makeExtraFeedItem(worldFor(42, 'empty'), 1, '2026-06-30').text).toContain('Studio ');
  });
});

describe('가상 세계 카드가 카드 API 검증을 통과한다', () => {
  it('시드 1~30·모든 시나리오: 상품 ID·링크 형식과 날짜 순서(선공개 시작일 <= 공개 예정일)', () => {
    let early = 0;
    for (let seed = 1; seed <= 30; seed++) {
      for (const scenario of SCENARIOS) {
        const s = initialState(launchWorld(seed, scenario));
        for (const c of s.cards) {
          const patch = Object.fromEntries(EDITABLE.map((k) => [k, c[k]]));
          expect(validateCardPatch(patch, s.fields), `${seed} ${scenario} ${c.id}`).toMatchObject({ ok: true });
          expect(checkDateOrder(c), `${seed} ${scenario} ${c.id}`).toEqual({});
          if (c.earlyDate && c.date) early += 1;
        }
      }
    }
    expect(early).toBeGreaterThan(0);
  });
  it('데이터 추가 스토어 소식의 상품 ID·링크도 카드 API 형식이다', () => {
    const world = worldFor(42, 'normal');
    for (let n = 1; n <= 40; n += EXTRA_KINDS.length) {
      const r = extractSchedule(makeExtraFeedItem(world, n, '2026-06-30').text);
      if (!r.ok) throw new Error('스토어 소식 추출 실패');
      expect(validateCardPatch({ productId: r.productId ?? '', link: r.link ?? '' }, DEFAULT_FIELDS)).toMatchObject({ ok: true });
    }
  });
});
