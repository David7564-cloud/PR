/**
 * ROI v2. 순수 함수이며 throw 하지 않는다.
 * laborValue 는 "절감 시간의 인건비 환산 가치"이고 실제 비용 절감이 아니다.
 */
export interface RoiInput {
  headcount: number;
  runsPerPersonMonth: number;
  beforeMinutes: number;
  afterMinutes: number;
  hourlyCost: number;
  buildCost: number;
  apiMonthly: number;
  infraMonthly: number;
  maintenanceMonthly: number;
  /** 0~100 (%) */
  adoptionRate: number;
}
export type RoiField = keyof RoiInput;
export const ROI_FIELDS = [
  'headcount', 'runsPerPersonMonth', 'beforeMinutes', 'afterMinutes', 'adoptionRate',
  'hourlyCost', 'buildCost', 'apiMonthly', 'infraMonthly', 'maintenanceMonthly',
] as const satisfies readonly RoiField[];
export type FieldError = 'required' | 'negative' | 'integer' | 'range';
export type RoiReason = 'no-cost' | 'no-payback' | 'no-build-cost';
export type Calc = { ok: true; value: number } | { ok: false; reason: RoiReason };
export interface RoiResult {
  savedHours: number;
  laborValue: number;
  monthlyOpex: number;
  monthlyNet: number;
  year1Net: number;
  year1Roi: Calc;
  paybackMonths: Calc;
  /** 자동화 후가 더 느림(절감 시간 음수) */
  slower: boolean;
  /** 1년 ROI 가 음수 */
  loss: boolean;
}
export type RoiOutcome = { ok: true; result: RoiResult } | { ok: false; errors: Partial<Record<RoiField, FieldError>> };

/** 설명용 가정값. 실제 업무 수치가 아니다. 비용은 0(지어내지 않음) → ROI 는 "산출 불가". */
export const ROI_DEFAULTS: RoiInput = {
  headcount: 1, runsPerPersonMonth: 220, beforeMinutes: 60, afterMinutes: 5, adoptionRate: 90,
  hourlyCost: 30000, buildCost: 0, apiMonthly: 0, infraMonthly: 0, maintenanceMonthly: 0,
};

export function validateRoi(input: Partial<Record<RoiField, unknown>>): Partial<Record<RoiField, FieldError>> {
  const errors: Partial<Record<RoiField, FieldError>> = {};
  for (const k of ROI_FIELDS) {
    const v = input[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) errors[k] = 'required';
    else if (v < 0) errors[k] = 'negative';
    else if (k === 'headcount' && (!Number.isInteger(v) || v < 1)) errors[k] = 'integer';
    else if (k === 'adoptionRate' && v > 100) errors[k] = 'range';
  }
  return errors;
}

export function calculateRoi(input: RoiInput): RoiOutcome {
  const errors = validateRoi(input);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const i = input;
  const savedHours = ((i.beforeMinutes - i.afterMinutes) * i.headcount * i.runsPerPersonMonth * (i.adoptionRate / 100)) / 60;
  const laborValue = savedHours * i.hourlyCost;
  const monthlyOpex = i.apiMonthly + i.infraMonthly + i.maintenanceMonthly;
  const monthlyNet = laborValue - monthlyOpex;
  const year1Net = monthlyNet * 12 - i.buildCost;
  const denominator = i.buildCost + monthlyOpex * 12;
  const year1Roi: Calc = denominator === 0 ? { ok: false, reason: 'no-cost' } : { ok: true, value: (year1Net / denominator) * 100 };
  const paybackMonths: Calc =
    monthlyNet <= 0 ? { ok: false, reason: 'no-payback' }
    : i.buildCost === 0 ? { ok: false, reason: 'no-build-cost' }
    : { ok: true, value: i.buildCost / monthlyNet };
  return {
    ok: true,
    result: { savedHours, laborValue, monthlyOpex, monthlyNet, year1Net, year1Roi, paybackMonths, slower: i.afterMinutes > i.beforeMinutes, loss: year1Roi.ok && year1Roi.value < 0 },
  };
}

export const SCENARIO_IDS = ['conservative', 'base', 'optimistic'] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];
/** 화면에 그대로 공개하는 배수. */
export const SCENARIOS: Record<ScenarioId, { adoption: number; maintenance: number }> = {
  conservative: { adoption: 0.6, maintenance: 1.5 },
  base: { adoption: 1, maintenance: 1 },
  optimistic: { adoption: 1.2, maintenance: 1 },
};

export function scenarioInput(i: RoiInput, id: ScenarioId): RoiInput {
  const s = SCENARIOS[id];
  if (id === 'base') return i;
  return { ...i, adoptionRate: Math.min(100, i.adoptionRate * s.adoption), maintenanceMonthly: i.maintenanceMonthly * s.maintenance };
}

export function calculateScenarios(i: RoiInput): Record<ScenarioId, RoiOutcome> {
  return { conservative: calculateRoi(scenarioInput(i, 'conservative')), base: calculateRoi(i), optimistic: calculateRoi(scenarioInput(i, 'optimistic')) };
}
