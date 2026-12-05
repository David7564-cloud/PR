import { describe, expect, it } from 'vitest';
import { calculateRoi, ROI_DEFAULTS, type RoiInput } from '@shared/engine/roi';

describe('calculateRoi', () => {
  it('기본값 (성공률 90%)', () => {
    const r = calculateRoi(ROI_DEFAULTS);
    expect(r.savedMinutesPerTask).toBeCloseTo(49.5);
    expect(r.savingRate).toBeCloseTo(0.825);
    expect(r.monthlyHours).toBeCloseTo(181.5);
    expect(r.yearlyHours).toBeCloseTo(2178);
    expect(r.monthlyCost).toBeCloseTo(5_445_000);
    expect(r.yearlyCost).toBeCloseTo(65_340_000);
    expect(r.monthlyAutomated).toBeCloseTo(198);
  });
  it('성공률 100%', () => {
    expect(calculateRoi({ ...ROI_DEFAULTS, successRate: 1 }).monthlyHours).toBeCloseTo(201.667, 2);
  });
  it('기존 0분이면 절감률 0', () => {
    expect(calculateRoi({ ...ROI_DEFAULTS, beforeMinutes: 0, afterMinutes: 0 }).savingRate).toBe(0);
  });
  it('자동화 후가 더 길면 음수', () => {
    expect(calculateRoi({ ...ROI_DEFAULTS, beforeMinutes: 5, afterMinutes: 10 }).savedMinutesPerTask).toBeLessThan(0);
  });
  it('잘못된 입력은 RangeError', () => {
    expect(() => calculateRoi({ ...ROI_DEFAULTS, dailyCount: -1 })).toThrow(RangeError);
    expect(() => calculateRoi({ ...ROI_DEFAULTS, successRate: 1.2 })).toThrow(RangeError);
    expect(() => calculateRoi({ ...ROI_DEFAULTS, workDays: 40 })).toThrow(RangeError);
    expect(() => calculateRoi({ ...ROI_DEFAULTS, hourlyCost: Number.NaN })).toThrow(RangeError);
  });
  it('필수 키가 없으면 RangeError', () => {
    const partial: Partial<RoiInput> = { ...ROI_DEFAULTS };
    delete partial.successRate;
    expect(() => calculateRoi(partial as RoiInput)).toThrow(RangeError);
  });
  it('추가 키는 무시한다', () => {
    const withExtra = { ...ROI_DEFAULTS, label: 'x' } as RoiInput;
    expect(calculateRoi(withExtra).monthlyHours).toBeCloseTo(181.5);
  });
});
