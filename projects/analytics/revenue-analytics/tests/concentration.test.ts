import { describe, expect, it } from 'vitest';
import { concentration, hhi, paretoCount, topShare } from '../concentration';

describe('집중도', () => {
  it('HHI 는 점유율(%) 제곱합, 0~10000', () => {
    expect(hhi([50, 50])).toBeCloseTo(5000);
    expect(hhi([10, 30, 50, 10, 0])).toBeCloseTo(3600);
    expect(hhi([7])).toBeCloseTo(10000);
    expect(hhi([])).toBe(0);
    expect(hhi([0, 0])).toBe(0);
  });
  it('파레토: 큰 순으로 더해 80% 에 닿는 최소 개수', () => {
    expect(paretoCount([50, 30, 10, 10])).toBe(2);
    expect(paretoCount([10, 10, 10, 10, 10])).toBe(4);
    expect(paretoCount([0])).toBe(0);
  });
  it('상위 n 점유율', () => {
    expect(topShare([10, 30, 50, 10, 0], 3)).toBeCloseTo(0.9);
    expect(topShare([], 3)).toBe(0);
  });
  it('concentration: 개수·HHI·파레토·상위 1·3·5', () => {
    const c = concentration([10, 30, 50, 10, 0]);
    expect(c.count).toBe(4);
    expect(c.hhi).toBeCloseTo(3600);
    expect(c.pareto).toBe(2);
    expect(c.paretoRatio).toBe(0.5);
    expect(c.top.map((t) => t.n)).toEqual([1, 3, 5]);
    expect(c.top.map((t) => t.share)).toEqual([0.5, 0.9, 1]);
  });
});

describe('엔진 규칙 고정(변이 시험에서 발견)', () => {
  it('HHI 는 음수·0 금액을 점유율 계산에서 뺀다', () => {
    expect(hhi([-5, 5])).toBeCloseTo(10000);
    expect(hhi([0, 5])).toBeCloseTo(10000);
  });
});
