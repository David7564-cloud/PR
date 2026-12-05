import { describe, expect, it } from 'vitest';
import { calculateRoi, calculateScenarios, ROI_DEFAULTS, scenarioInput, validateRoi, type RoiInput } from '@shared/engine/roi';

const ok = (i: RoiInput) => {
  const r = calculateRoi(i);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.result;
};
const COSTS: RoiInput = { ...ROI_DEFAULTS, buildCost: 10_000_000, apiMonthly: 100_000, infraMonthly: 50_000, maintenanceMonthly: 350_000 };

describe('calculateRoi v2', () => {
  it('기본값: 비용 0 이면 ROI 산출 불가, 회수 기간은 초기 비용 없음', () => {
    const r = ok(ROI_DEFAULTS);
    expect(r.savedHours).toBeCloseTo(181.5);
    expect(r.laborValue).toBeCloseTo(5_445_000);
    expect(r.monthlyOpex).toBe(0);
    expect(r.monthlyNet).toBeCloseTo(5_445_000);
    expect(r.year1Net).toBeCloseTo(65_340_000);
    expect(r.year1Roi).toEqual({ ok: false, reason: 'no-cost' });
    expect(r.paybackMonths).toEqual({ ok: false, reason: 'no-build-cost' });
    expect(r.slower).toBe(false);
    expect(r.loss).toBe(false);
  });
  it('비용이 있으면 공식대로 ROI 와 회수 기간', () => {
    const r = ok(COSTS);
    expect(r.monthlyOpex).toBe(500_000);
    expect(r.monthlyNet).toBeCloseTo(4_945_000);
    expect(r.year1Net).toBeCloseTo(49_340_000);
    expect(r.year1Roi.ok && r.year1Roi.value).toBeCloseTo(308.375);
    expect(r.paybackMonths.ok && r.paybackMonths.value).toBeCloseTo(2.0222, 3);
  });
  it('월 순이익 ≤ 0 이면 회수 불가, 음수 ROI 는 손실', () => {
    const r = ok({ ...COSTS, hourlyCost: 1000 });
    expect(r.monthlyNet).toBeCloseTo(-318_500);
    expect(r.paybackMonths).toEqual({ ok: false, reason: 'no-payback' });
    expect(r.year1Roi.ok && r.year1Roi.value).toBeCloseTo(-86.3875);
    expect(r.loss).toBe(true);
  });
  it('자동화 후가 더 길면 절감 시간 음수와 slower', () => {
    const r = ok({ ...ROI_DEFAULTS, afterMinutes: 90 });
    expect(r.savedHours).toBeCloseTo(-99);
    expect(r.slower).toBe(true);
  });
  it('도입률 0 이면 절감 0', () => {
    expect(ok({ ...ROI_DEFAULTS, adoptionRate: 0 }).savedHours).toBe(0);
  });
});

describe('validateRoi', () => {
  it('빈 값·음수·정수 아님·범위 밖', () => {
    expect(validateRoi({ ...ROI_DEFAULTS, hourlyCost: Number.NaN }).hourlyCost).toBe('required');
    expect(validateRoi({ ...ROI_DEFAULTS, apiMonthly: -1 }).apiMonthly).toBe('negative');
    expect(validateRoi({ ...ROI_DEFAULTS, headcount: 1.5 }).headcount).toBe('integer');
    expect(validateRoi({ ...ROI_DEFAULTS, headcount: 0 }).headcount).toBe('integer');
    expect(validateRoi({ ...ROI_DEFAULTS, adoptionRate: 150 }).adoptionRate).toBe('range');
  });
  it('키가 없으면 required, 오류가 있으면 결과를 만들지 않는다', () => {
    const partial: Partial<RoiInput> = { ...ROI_DEFAULTS };
    delete partial.buildCost;
    const r = calculateRoi(partial as RoiInput);
    expect(r).toEqual({ ok: false, errors: { buildCost: 'required' } });
  });
  it('정상 입력은 오류 없음', () => {
    expect(validateRoi(ROI_DEFAULTS)).toEqual({});
  });
});

describe('시나리오', () => {
  it('보수: 도입률 ×0.6, 유지보수 ×1.5 · 낙관: 도입률 ×1.2 (최대 100)', () => {
    expect(scenarioInput(COSTS, 'conservative')).toMatchObject({ adoptionRate: 54, maintenanceMonthly: 525_000 });
    expect(scenarioInput(COSTS, 'base')).toEqual(COSTS);
    expect(scenarioInput(COSTS, 'optimistic').adoptionRate).toBe(100);
    expect(scenarioInput({ ...COSTS, adoptionRate: 50 }, 'optimistic').adoptionRate).toBe(60);
  });
  it('세 시나리오를 모두 계산한다', () => {
    const s = calculateScenarios(ROI_DEFAULTS);
    expect(Object.keys(s)).toEqual(['conservative', 'base', 'optimistic']);
    expect(s.conservative.ok && s.conservative.result.savedHours).toBeCloseTo(108.9);
    expect(s.optimistic.ok && s.optimistic.result.savedHours).toBeCloseTo(201.667, 2);
  });
});
