import { describe, expect, it } from 'vitest';
import { createRandom, hashSeed } from '@synthetic/prng';

describe('createRandom', () => {
  it('같은 시드는 같은 수열', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()));
  });
  it('다른 시드는 다른 수열', () => {
    expect(createRandom(1).next()).not.toBe(createRandom(2).next());
  });
  it('int 는 양 끝 포함 범위', () => {
    const r = createRandom(7);
    const seen = new Set(Array.from({ length: 1000 }, () => r.int(3, 7)));
    expect([...seen].sort()).toEqual([3, 4, 5, 6, 7]);
  });
  it('pick 빈 배열은 오류', () => {
    expect(() => createRandom(1).pick([])).toThrow(RangeError);
  });
  it('fork 는 부모 소비와 무관하게 결정적', () => {
    const parent = createRandom(9);
    const first = parent.fork('x').next();
    parent.next();
    parent.next();
    expect(parent.fork('x').next()).toBe(first);
    expect(createRandom(9).fork('y').next()).not.toBe(first);
  });
  it('normal 평균이 근사한다', () => {
    const r = createRandom(3);
    const xs = Array.from({ length: 5000 }, () => r.normal(10, 2));
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(Math.abs(mean - 10)).toBeLessThan(0.15);
  });
  it('shuffle 은 원본을 바꾸지 않는다', () => {
    const src = [1, 2, 3, 4, 5];
    const out = createRandom(5).shuffle(src);
    expect(src).toEqual([1, 2, 3, 4, 5]);
    expect([...out].sort()).toEqual(src);
  });
});

describe('hashSeed', () => {
  it('라벨마다 다른 값', () => {
    expect(hashSeed(1, 'a')).not.toBe(hashSeed(1, 'b'));
    expect(hashSeed(1, 'a')).toBe(hashSeed(1, 'a'));
  });
});
