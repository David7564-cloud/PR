import { describe, expect, it } from 'vitest';
import {
  ANOMALY_DAYS, applyRevenueScenario, CHANNEL_IDS, generateRevenueWorld, PAYMENT_IDS, RA_GENRES, revenueWorld, WORLD_DAYS, type RevenueWorld,
} from '@synthetic/revenue-world';
import { REGIONS } from '@synthetic/names';
import { addDays } from '@synthetic/world';

const W42 = generateRevenueWorld(42);

/** 날짜별 금액 합계 */
function dailySum(w: RevenueWorld): Map<string, number> {
  const m = new Map<string, number>();
  for (const f of w.facts) m.set(f.date, (m.get(f.date) ?? 0) + f.amount);
  return m;
}
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

describe('거래액 세계: 구성', () => {
  it('같은 시드는 같은 세계', () => {
    const again = generateRevenueWorld(42);
    expect(again.contents).toEqual(W42.contents);
    expect(again.facts.length).toBe(W42.facts.length);
    expect(again.facts.slice(0, 50)).toEqual(W42.facts.slice(0, 50));
  });
  it('730일, 담당자 4·파트너 8·콘텐츠 20, 국가 5개·장르 6개를 모두 쓴다', () => {
    expect([W42.startDate, W42.endDate]).toEqual(['2024-07-01', '2026-06-30']);
    expect(addDays(W42.startDate, WORLD_DAYS - 1)).toBe(W42.endDate);
    expect([W42.managers.length, W42.partners.length, W42.contents.length]).toEqual([4, 8, 20]);
    expect(new Set(W42.partners.map((p) => p.country))).toEqual(new Set(REGIONS));
    expect(new Set(W42.contents.map((c) => c.genre))).toEqual(new Set(RA_GENRES));
    for (const p of W42.partners) expect(W42.contents.some((c) => c.partnerId === p.id), p.id).toBe(true);
    expect(W42.contents.map((c) => c.id).slice(0, 2)).toEqual(['ttl-001', 'ttl-002']);
  });
  it('마지막 두 콘텐츠는 최근 공개(끝 날짜 45~20일 전)', () => {
    for (const c of W42.contents.slice(-2)) {
      expect(c.releaseDate >= addDays(W42.endDate, -45) && c.releaseDate <= addDays(W42.endDate, -20), c.id).toBe(true);
    }
  });
});

describe('거래액 세계: 행 규칙', () => {
  it('약 4만 행, 공개일 이전 거래 없음, 구매자 ≤ 건수, 취소 ≤ 금액, 정수', () => {
    expect(W42.facts.length).toBeGreaterThanOrEqual(30_000);
    expect(W42.facts.length).toBeLessThanOrEqual(50_000);
    const release = new Map(W42.contents.map((c) => [c.id, c.releaseDate]));
    const bad = W42.facts.filter(
      (f) =>
        f.date < release.get(f.contentId)! ||
        !(CHANNEL_IDS as readonly string[]).includes(f.channelId) ||
        !(PAYMENT_IDS as readonly string[]).includes(f.paymentId) ||
        !Number.isInteger(f.amount) || f.amount < 1 ||
        !Number.isInteger(f.units) || f.units < 1 ||
        !Number.isInteger(f.buyers) || f.buyers < 1 || f.buyers > f.units ||
        !Number.isInteger(f.cancelAmount) || f.cancelAmount < 0 || f.cancelAmount > f.amount,
    );
    expect(bad).toEqual([]);
  });
  it('날짜·콘텐츠·채널마다 결제수단 1~2개, 같은 결제수단은 한 번', () => {
    const per = new Map<string, string[]>();
    for (const f of W42.facts) {
      const k = `${f.date}|${f.contentId}|${f.channelId}`;
      per.set(k, [...(per.get(k) ?? []), f.paymentId]);
    }
    const counts = [...per.values()].map((p) => p.length);
    expect(Math.min(...counts)).toBe(1);
    expect(Math.max(...counts)).toBe(2);
    expect([...per.values()].every((p) => new Set(p).size === p.length)).toBe(true);
  });
  it('이상치 날짜는 앞뒤 7일 중앙값과 크게 다르다', () => {
    const sums = dailySum(W42);
    const around = (d: string) => [-7, -6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 7].map((k) => sums.get(addDays(d, k)) ?? 0);
    for (const a of ANOMALY_DAYS) {
      const d = addDays(W42.endDate, -a.offset);
      const ratio = sums.get(d)! / median(around(d));
      if (a.factor > 1) expect(ratio, d).toBeGreaterThan(2);
      else expect(ratio, d).toBeLessThan(0.5);
    }
  });
  it('측정용 프로모션 2개가 들어 있고, 같은 콘텐츠·채널의 캠페인은 겹치지 않는다', () => {
    expect(W42.campaigns.find((c) => c.contentId === 'ttl-001' && c.channelId === 'ch-dom' && c.start === addDays(W42.endDate, -30))).toBeTruthy();
    expect(W42.campaigns.find((c) => c.contentId === 'ttl-002' && c.channelId === 'ch-intl' && c.start === addDays(W42.endDate, -26))).toBeTruthy();
    expect(new Set(W42.campaigns.map((c) => c.id)).size).toBe(W42.campaigns.length);
    for (const a of W42.campaigns) {
      for (const b of W42.campaigns) {
        if (a.id >= b.id || a.contentId !== b.contentId || a.channelId !== b.channelId) continue;
        expect(a.end < b.start || b.end < a.start, `${a.id}·${b.id}`).toBe(true);
      }
    }
  });
  it('seed 1~5 도 국가 5개·장르 6개·행 수 범위를 지킨다', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const w = generateRevenueWorld(seed);
      expect(new Set(w.partners.map((p) => p.country)).size, String(seed)).toBe(5);
      expect(new Set(w.contents.map((c) => c.genre)).size, String(seed)).toBe(6);
      expect(w.facts.length >= 30_000 && w.facts.length <= 50_000, String(seed)).toBe(true);
    }
  }, 30_000);
});

describe('거래액 세계: 시나리오', () => {
  it('정상은 배열을 복사하고, 빈 데이터는 파트너·콘텐츠·캠페인·행이 없다', () => {
    const n = applyRevenueScenario(W42, 'normal');
    expect(n.facts).not.toBe(W42.facts);
    expect(n.facts).toEqual(W42.facts);
    const e = revenueWorld(42, 'empty');
    expect([e.partners.length, e.contents.length, e.campaigns.length, e.facts.length]).toEqual([0, 0, 0, 0]);
  });
  it('오류는 행 빠짐·중복·금액 형식 오류(NaN)를 넣는다', () => {
    const e = revenueWorld(42, 'error');
    expect(e.scenario).toBe('error');
    expect(e.facts.some((f) => Number.isNaN(f.amount))).toBe(true);
    const keys = e.facts.map((f) => `${f.date}|${f.contentId}|${f.channelId}|${f.paymentId}`);
    expect(new Set(keys).size).toBeLessThan(keys.length);
    expect(new Set(keys).size).toBeLessThan(W42.facts.length);
  });
});
