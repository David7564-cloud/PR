import { describe, expect, it } from 'vitest';
import { careerSpan, formatYm, monthsBetween } from '@shared/content/period';

describe('경력 기간', () => {
  it('monthsBetween 은 달 차이, 음수는 0', () => {
    expect(monthsBetween('2016-08', '2022-12')).toBe(76);
    expect(monthsBetween('2026-07', '2026-01')).toBe(0);
  });
  it('careerSpan 은 가장 이른 시작부터 기준일 달까지', () => {
    expect(careerSpan(['2023-01', '2016-08', '2026-07'], '2026-12-01')).toEqual({ years: 10, months: 4 });
  });
  it('formatYm 은 YYYY.MM', () => {
    expect(formatYm('2016-08')).toBe('2016.08');
  });
});
