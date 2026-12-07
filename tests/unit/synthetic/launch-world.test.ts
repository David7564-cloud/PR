import { describe, expect, it } from 'vitest';
import {
  COLLABS, DATE_SPAN, FEED_OVERLAP, FEED_PER_SOURCE, FEED_SOURCES, KINDS, launchWorld, LW_MANAGER_COUNT, LW_PARTNER_COUNT,
  RELEASE_COUNT, UPDATE_COUNT,
} from '@synthetic/launch-world';
import { REGIONS } from '@synthetic/names';
import { addDays, daysBetween, DEFAULT_END_DATE } from '@synthetic/world';

const TITLE_RE = /^Project [A-Z][a-z]+ \d{2}$/;

describe('launchWorld', () => {
  it('같은 시드는 같은 세계, 다른 시드는 다른 세계', () => {
    expect(launchWorld(7, 'normal')).toEqual(launchWorld(7, 'normal'));
    expect(launchWorld(7, 'normal').contents.map((c) => c.title)).not.toEqual(launchWorld(8, 'normal').contents.map((c) => c.title));
  });

  it('카드 원본 40개(신규 출시 30, 업데이트 10), 파트너 8, 담당 4', () => {
    const w = launchWorld(42, 'normal');
    expect(w.today).toBe(DEFAULT_END_DATE);
    expect(w.contents).toHaveLength(RELEASE_COUNT + UPDATE_COUNT);
    expect(w.contents.filter((c) => c.kind === 'release')).toHaveLength(RELEASE_COUNT);
    expect(w.contents.filter((c) => c.kind === 'update')).toHaveLength(UPDATE_COUNT);
    expect(w.partners).toHaveLength(LW_PARTNER_COUNT);
    expect(w.managers).toHaveLength(LW_MANAGER_COUNT);
    for (const k of KINDS) expect(w.contents.some((c) => c.kind === k)).toBe(true);
  });

  it('이름·id 형식과 날짜 범위', () => {
    for (const seed of [1, 2, 3, 42, 99]) {
      const w = launchWorld(seed, 'normal');
      const titles = w.contents.map((c) => c.title);
      expect(new Set(titles).size).toBe(titles.length);
      for (const c of w.contents) {
        expect(c.id).toMatch(/^cnt-\d{3}$/);
        expect(c.title).toMatch(TITLE_RE);
        for (const a of c.aliases) {
          expect(a).toMatch(TITLE_RE);
          expect(titles).not.toContain(a);
        }
        if (c.productId) expect(c.productId).toMatch(/^pid-\d{4}$/);
        if (c.link) expect(c.link).toMatch(/^vstore\/[a-z0-9-]+$/);
        if (c.date) expect(Math.abs(daysBetween(w.today, c.date))).toBeLessThanOrEqual(DATE_SPAN);
        if (c.earlyDate) {
          expect(c.date).not.toBe('');
          expect(c.earlyDate < c.date).toBe(true);
        }
        expect(COLLABS).toContain(c.collab);
        expect(c.statusSince <= w.today).toBe(true);
        expect(w.partners.some((p) => p.id === c.partnerId)).toBe(true);
      }
      const pids = w.contents.map((c) => c.productId).filter(Boolean);
      expect(new Set(pids).size).toBe(pids.length);
    }
  });

  it('고정 카드 8장이 앞에 있다: 날짜 미정·지남·임박·미판단·협업 안 함·검토·선공개 시작일·상품 ID 없음', () => {
    const w = launchWorld(42, 'normal');
    const pins = w.contents.slice(0, 8);
    expect(pins.some((c) => c.date === '')).toBe(true);
    expect(pins.some((c) => c.date !== '' && c.date < w.today)).toBe(true);
    expect(pins.some((c) => c.date !== '' && daysBetween(w.today, c.date) >= 0 && daysBetween(w.today, c.date) <= 7)).toBe(true);
    expect(pins.some((c) => c.collab === 'undecided')).toBe(true);
    expect(pins.some((c) => c.collab === 'none')).toBe(true);
    expect(pins.some((c) => c.collab === 'review' && daysBetween(c.statusSince, w.today) > 14)).toBe(true);
    expect(pins.some((c) => c.earlyDate !== '' && !c.supports.includes('early-access'))).toBe(true);
    expect(pins.some((c) => c.productId === '' && c.date !== '')).toBe(true);
    expect(pins.some((c) => c.aliases.length > 0)).toBe(true);
  });

  it('피드: 원천 3종 × 8건, 원천마다 3건은 기존 카드와 링크·상품 ID·이름(별칭)으로 겹친다', () => {
    const w = launchWorld(42, 'normal');
    expect(w.feed).toHaveLength(FEED_SOURCES.length * FEED_PER_SOURCE);
    const ids = w.feed.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const src of FEED_SOURCES) {
      const items = w.feed.filter((f) => f.source === src);
      expect(items).toHaveLength(FEED_PER_SOURCE);
      expect(items.filter((f) => f.contentId !== null)).toHaveLength(FEED_OVERLAP);
      for (const f of items) expect(f.date <= w.today).toBe(true);
    }
    const byId = new Map(w.contents.map((c) => [c.id, c]));
    const store = w.feed.filter((f) => f.source === 'store' && f.contentId);
    for (const f of store) expect(f.text).toContain(byId.get(f.contentId!)!.productId);
    const news = w.feed.filter((f) => f.source === 'news' && f.contentId);
    for (const f of news) expect(f.text).toContain(byId.get(f.contentId!)!.link);
    const meeting = w.feed.filter((f) => f.source === 'meeting' && f.contentId);
    expect(meeting.some((f) => byId.get(f.contentId!)!.aliases.some((a) => f.text.includes(a)))).toBe(true);
  });

  it('담당: 고정 카드는 모두 담당이 있고, 무작위 카드는 담당 미정(빈 값)이거나 파트너의 담당이다', () => {
    for (const seed of [1, 2, 3, 42, 99]) {
      const w = launchWorld(seed, 'normal');
      const partnerManager = new Map(w.partners.map((p) => [p.id, p.managerId]));
      w.contents.forEach((c, i) => {
        if (i < 8) expect(c.managerId, c.id).not.toBe('');
        if (c.managerId) expect(c.managerId, c.id).toBe(partnerManager.get(c.partnerId));
      });
    }
  });

  it('파트너 국가 5개가 각각 1곳 이상', () => {
    for (const seed of [1, 2, 3, 42, 99]) {
      const w = launchWorld(seed, 'normal');
      for (const r of REGIONS) expect(w.partners.some((p) => p.country === r), `${seed}:${r}`).toBe(true);
    }
  });

  it('스토어 겹침 소식은 링크가 없는 카드라 상품 ID 로만 맞춰진다', () => {
    for (const seed of [1, 2, 3, 42, 99]) {
      const w = launchWorld(seed, 'normal');
      const byId = new Map(w.contents.map((c) => [c.id, c]));
      const store = w.feed.filter((f) => f.source === 'store' && f.contentId);
      expect(store).toHaveLength(FEED_OVERLAP);
      for (const f of store) {
        const c = byId.get(f.contentId!)!;
        expect(c.link, `${seed}:${c.id}`).toBe('');
        expect(c.productId).not.toBe('');
        expect(f.text).toContain(c.productId);
      }
    }
  });

  it('새 소식(겹치지 않는 것)의 언급 날짜는 오늘 뒤, 새 상품 ID 는 기존과 겹치지 않는다', () => {
    const w = launchWorld(42, 'normal');
    const pids = new Set(w.contents.map((c) => c.productId).filter(Boolean));
    for (const f of w.feed.filter((x) => x.contentId === null)) {
      const date = /\d{4}-\d{2}-\d{2}/.exec(f.text)?.[0];
      if (date) expect(date > w.today && date <= addDays(w.today, 120)).toBe(true);
      const pid = /pid-\d{4}/.exec(f.text)?.[0];
      if (pid) expect(pids.has(pid)).toBe(false);
    }
  });

  it('오류 시나리오: 원천마다 새 소식 하나는 날짜 미정, 하나는 없는 날짜', () => {
    const w = launchWorld(42, 'error');
    for (const src of FEED_SOURCES) {
      const fresh = w.feed.filter((f) => f.source === src && f.contentId === null);
      expect(fresh.some((f) => f.text.includes('날짜 미정'))).toBe(true);
      expect(fresh.some((f) => /\d{4}-13-01/.test(f.text))).toBe(true);
    }
    expect(w.contents).toEqual(launchWorld(42, 'normal').contents);
  });

  it('빈 시나리오: 파트너·카드·피드 없음, 담당자는 남는다', () => {
    const w = launchWorld(42, 'empty');
    expect(w.partners).toEqual([]);
    expect(w.contents).toEqual([]);
    expect(w.feed).toEqual([]);
    expect(w.managers).toHaveLength(LW_MANAGER_COUNT);
  });
});
