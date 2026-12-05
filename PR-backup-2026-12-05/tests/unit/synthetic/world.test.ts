import { describe, expect, it } from 'vitest';
import { addDays, dateRange, generateWorld, SPIKE_PROBABILITY, STAGES } from '@synthetic/world';

const w = generateWorld({ seed: 42 });

describe('날짜 도우미', () => {
  it('addDays / dateRange', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(dateRange('2026-01-30', '2026-02-02')).toEqual(['2026-01-30', '2026-01-31', '2026-02-01', '2026-02-02']);
  });
});

describe('generateWorld', () => {
  it('결정적이다', () => {
    expect(JSON.stringify(generateWorld({ seed: 42 }))).toBe(JSON.stringify(w));
    expect(generateWorld({ seed: 43 }).titles[0].name).not.toBe(w.titles[0].name);
  });
  it('기간은 endDate 까지 days 일', () => {
    expect(w.endDate).toBe('2026-06-30');
    expect(w.startDate).toBe(addDays('2026-06-30', -89));
  });
  it('엔터티 관계가 유지된다', () => {
    const managerIds = new Set(w.managers.map((m) => m.id));
    const partnerIds = new Set(w.partners.map((p) => p.id));
    const marketIds = new Set(w.markets.map((m) => m.id));
    const titleIds = new Set(w.titles.map((t) => t.id));
    w.partners.forEach((p) => expect(managerIds.has(p.managerId)).toBe(true));
    w.titles.forEach((t) => {
      expect(partnerIds.has(t.partnerId)).toBe(true);
      expect(t.marketIds[0]).toBe(w.markets.find((m) => m.isHome)!.id);
      t.marketIds.forEach((id) => expect(marketIds.has(id)).toBe(true));
    });
    w.metrics.forEach((m) => {
      expect(titleIds.has(m.titleId)).toBe(true);
      expect(marketIds.has(m.marketId)).toBe(true);
    });
    w.campaigns.forEach((c) => expect(titleIds.has(c.titleId)).toBe(true));
    w.events.forEach((e) => expect(titleIds.has(e.titleId)).toBe(true));
  });
  it('지표는 기간·출시일·종료일 안에만 있고 중복이 없다', () => {
    const byId = new Map(w.titles.map((t) => [t.id, t]));
    const keys = new Set<string>();
    w.metrics.forEach((m) => {
      const t = byId.get(m.titleId)!;
      expect(m.date >= w.startDate && m.date <= w.endDate).toBe(true);
      expect(m.date >= t.releaseDate).toBe(true);
      if (t.closeDate) expect(m.date <= t.closeDate).toBe(true);
      expect(Number.isInteger(m.revenue) && m.revenue >= 0).toBe(true);
      keys.add(`${m.date}|${m.titleId}|${m.marketId}`);
    });
    expect(keys.size).toBe(w.metrics.length);
    expect(w.metrics.length).toBeGreaterThan(500);
  });
  it('연락처는 example.com, 유통 채널은 (Demo)', () => {
    [...w.managers, ...w.partners].forEach((x) => expect(x.email.endsWith('@example.com')).toBe(true));
    w.markets.forEach((m) => expect(m.name).toContain('(Demo)'));
  });
  it('이벤트 문구는 가상 표기를 포함하고 날짜순', () => {
    w.events.forEach((e) => expect(e.text.startsWith('[가상 ')).toBe(true));
    w.events.forEach((e) => expect(e.text).not.toMatch(/신작|출시/));
    expect(w.events.some((e) => e.text.includes('공개'))).toBe(true);
    const dates = w.events.map((e) => e.date);
    expect([...dates].sort()).toEqual(dates);
  });
  it('이벤트는 endDate 이후에 없다', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const x = generateWorld({ seed });
      x.events.forEach((e) => expect(e.date <= x.endDate).toBe(true));
    }
  });
  it('seed 1~20 에서 모든 단계가 나오고 각각 2% 이상이다', () => {
    const counts = new Map<string, number>();
    let total = 0;
    for (let seed = 1; seed <= 20; seed++) {
      generateWorld({ seed }).titles.forEach((t) => {
        counts.set(t.stage, (counts.get(t.stage) ?? 0) + 1);
        total += 1;
      });
    }
    expect([...counts.keys()].sort()).toEqual([...STAGES].sort());
    const rare = STAGES.filter((s) => (counts.get(s) ?? 0) / total < 0.02);
    expect(rare).toEqual([]);
  });
  it('캠페인은 타이틀 활동 기간 안에 있다', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const x = generateWorld({ seed });
      const byId = new Map(x.titles.map((t) => [t.id, t]));
      x.campaigns.forEach((c) => {
        const t = byId.get(c.titleId)!;
        expect(c.start <= c.end).toBe(true);
        expect(c.start >= t.releaseDate).toBe(true);
        if (t.closeDate) expect(c.end <= t.closeDate).toBe(true);
        expect(t.marketIds).toContain(c.marketId);
      });
    }
  });
  it('급등(spike) 이벤트가 있고 다른 난수 흐름을 바꾸지 않는다', () => {
    expect(SPIKE_PROBABILITY).toBeGreaterThan(0);
    const plain = generateWorld({ seed: 42, spikeProbability: 0 });
    expect(plain.titles).toEqual(w.titles);
    expect(plain.campaigns).toEqual(w.campaigns);
    expect(plain.events).toEqual(w.events);
    expect(plain.metrics.length).toBe(w.metrics.length);
    let spikes = 0;
    w.metrics.forEach((m, i) => {
      const p = plain.metrics[i];
      expect([m.date, m.titleId, m.marketId]).toEqual([p.date, p.titleId, p.marketId]);
      if (m.revenue === p.revenue) return;
      spikes += 1;
      if (p.revenue >= 50) {
        const ratio = m.revenue / p.revenue;
        expect(ratio >= 1.45 && ratio <= 3.05).toBe(true);
      }
    });
    expect(spikes).toBeGreaterThan(0);
  });
  it('잘못된 옵션은 RangeError', () => {
    expect(() => generateWorld({ seed: 1, days: 0 })).toThrow(RangeError);
    expect(() => generateWorld({ seed: 1, managerCount: 0 })).toThrow(RangeError);
    expect(() => generateWorld({ seed: 1, partnerCount: 0 })).toThrow(RangeError);
    expect(() => generateWorld({ seed: 1, days: 1.5 })).toThrow(RangeError);
  });
});
