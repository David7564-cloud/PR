import { describe, expect, it } from 'vitest';
import { formatPct, formatShare } from '../src/format';

describe('format', () => {
  it('증감률·비중', () => {
    expect([formatPct(0.125), formatPct(-0.03), formatPct(0), formatPct(null)]).toEqual(['+12.5%', '-3.0%', '0.0%', '-']);
    expect(formatShare(0.756)).toBe('75.6%');
  });
});
