export interface RoiInput {
  beforeMinutes: number;
  afterMinutes: number;
  dailyCount: number;
  workDays: number;
  hourlyCost: number;
  /** 0~1 */
  successRate: number;
}

export interface RoiResult {
  savedMinutesPerTask: number;
  savingRate: number;
  monthlyHours: number;
  yearlyHours: number;
  monthlyCost: number;
  yearlyCost: number;
  monthlyAutomated: number;
}

/** 가상 시뮬레이션용 기본값. 실제 성과가 아니다. */
export const ROI_DEFAULTS: RoiInput = { beforeMinutes: 60, afterMinutes: 5, dailyCount: 10, workDays: 22, hourlyCost: 30000, successRate: 0.9 };

const ROI_KEYS = ['beforeMinutes', 'afterMinutes', 'dailyCount', 'workDays', 'hourlyCost', 'successRate'] as const satisfies readonly (keyof RoiInput)[];

/**
 * 실패 건은 기존 시간으로 처리한다고 가정한다. 입력의 추가 키는 무시한다.
 * afterMinutes > beforeMinutes 이면 절감 수치가 음수가 된다(의도된 동작): 음수 = 자동화 후가 더 느림; UI 는 경고로 표시.
 */
export function calculateRoi(i: RoiInput): RoiResult {
  for (const k of ROI_KEYS) {
    const v: unknown = i[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new RangeError(`${k} 는 0 이상의 숫자여야 합니다`);
  }
  if (i.successRate > 1) throw new RangeError('successRate 는 0~1 이어야 합니다');
  if (i.workDays > 31) throw new RangeError('workDays 는 31 이하여야 합니다');
  const saved = (i.beforeMinutes - i.afterMinutes) * i.successRate;
  const monthlyHours = (saved * i.dailyCount * i.workDays) / 60;
  return {
    savedMinutesPerTask: saved,
    savingRate: i.beforeMinutes === 0 ? 0 : saved / i.beforeMinutes,
    monthlyHours,
    yearlyHours: monthlyHours * 12,
    monthlyCost: monthlyHours * i.hourlyCost,
    yearlyCost: monthlyHours * 12 * i.hourlyCost,
    monthlyAutomated: i.dailyCount * i.workDays * i.successRate,
  };
}
