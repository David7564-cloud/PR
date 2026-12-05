import { describe, expect, it } from 'vitest';
import { DEFAULT_SEED, MAX_SEED, parseScenario, parseSeed } from '@shared/demo-kit/seed';

describe('parseSeed', () => {
  it('0 이상 MAX_SEED 이하의 10진 정수만 받는다', () => {
    expect(parseSeed('7')).toBe(7);
    expect(parseSeed('0')).toBe(0);
    expect(parseSeed(String(MAX_SEED))).toBe(MAX_SEED);
  });
  it('잘못된 값은 기본 시드(또는 지정한 fallback)', () => {
    for (const raw of [null, undefined, '', 'abc', '-1', '1.5', '1e3', ' 7', String(MAX_SEED + 1), '12345678901']) {
      expect(parseSeed(raw), String(raw)).toBe(DEFAULT_SEED);
    }
    expect(parseSeed('x', 3)).toBe(3);
  });
});

describe('parseScenario', () => {
  it('알 수 없는 값은 normal', () => {
    expect(parseScenario('error')).toBe('error');
    expect(parseScenario('empty')).toBe('empty');
    expect(parseScenario('normal')).toBe('normal');
    expect(parseScenario('ERROR')).toBe('normal');
    expect(parseScenario(null)).toBe('normal');
  });
});
