import { describe, expect, it } from 'vitest';
import { applyScenario, isScenario } from '@synthetic/scenarios';
import { generateWorld } from '@synthetic/world';

const base = generateWorld({ seed: 42 });

describe('applyScenario', () => {
  it('normal 은 그대로, 결함 없음', () => {
    const w = applyScenario(base, 'normal');
    expect(w.metrics).toEqual(base.metrics);
    expect(w.faults).toEqual([]);
  });
  it('normal 결과를 바꿔도 원본 세계는 그대로다', () => {
    const before = JSON.stringify(base);
    const w = applyScenario(base, 'normal');
    w.metrics.pop();
    w.titles.push(w.titles[0]);
    w.markets.length = 0;
    w.managers.length = 0;
    w.partners.length = 0;
    w.campaigns.length = 0;
    w.events.length = 0;
    expect(JSON.stringify(base)).toBe(before);
  });
  it('empty 는 유통 채널·담당자만 남긴다', () => {
    const w = applyScenario(base, 'empty');
    expect(w.managers.length).toBe(base.managers.length);
    expect(w.partners).toEqual([]);
    expect(w.campaigns).toEqual([]);
    expect(w.titles).toEqual([]);
    expect(w.metrics).toEqual([]);
    expect(w.events).toEqual([]);
    expect(w.markets.length).toBe(base.markets.length);
  });
  it('error 는 누락·중복·형식오류를 주입하고 수가 맞다', () => {
    const w = applyScenario(base, 'error');
    const count = (k: string) => w.faults.filter((f) => f.kind === k).length;
    expect(count('missing-day')).toBeGreaterThan(0);
    expect(count('duplicate-row')).toBeGreaterThan(0);
    expect(count('malformed-row')).toBeGreaterThan(0);
    expect(w.metrics.length).toBe(base.metrics.length - count('missing-day') + count('duplicate-row'));
    expect(w.metrics.filter((m) => Number.isNaN(m.revenue)).length).toBe(count('malformed-row'));
    expect(JSON.stringify(applyScenario(base, 'error'))).toBe(JSON.stringify(w));
  });
  it('isScenario', () => {
    expect(isScenario('error')).toBe(true);
    expect(isScenario('broken')).toBe(false);
  });
});
