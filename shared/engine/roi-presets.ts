import { ROI_DEFAULTS, type RoiInput } from './roi';

/**
 * 데모별 ROI 프리셋. 모두 화면 설명용 가정값이며 실제 업무 수치·성과가 아니다(근거 분류 SIMULATION).
 * v1 값(처리 시간, 일 건수, 성공률)을 그대로 옮겼다: 1인, 월 실행 = 일 건수 × 22일, 도입률 = 성공률.
 * 비용은 지어내지 않으므로 0이다. 키는 라이브 데모 manifest id 와 같아야 한다(단위 테스트가 확인).
 */
const preset = (beforeMinutes: number, afterMinutes: number, dailyCount: number, successRate: number): RoiInput => ({
  ...ROI_DEFAULTS,
  headcount: 1,
  runsPerPersonMonth: dailyCount * 22,
  beforeMinutes,
  afterMinutes,
  adoptionRate: Math.round(successRate * 100),
});

export const ROI_PRESETS: Readonly<Record<string, RoiInput>> = {
  'revenue-analytics': preset(90, 10, 2, 0.95),
  'launch-calendar': preset(15, 3, 10, 0.85),
  'market-watch': preset(40, 5, 1, 0.9),
  'partner-outreach': preset(20, 4, 15, 0.8),
  'agent-office': preset(10, 2, 12, 0.85),
  'partner-landing': preset(8, 1, 20, 0.9),
};
