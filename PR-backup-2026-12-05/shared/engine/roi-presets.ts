import type { RoiInput } from './roi';

/**
 * 데모별 ROI 프리셋. 모두 화면 설명용 가정값이며 실제 업무 수치·성과가 아니다.
 * 키는 라이브 데모 manifest id 와 같아야 한다(단위 테스트가 확인).
 */
export const ROI_PRESETS: Readonly<Record<string, RoiInput>> = {
  'revenue-analytics': { beforeMinutes: 90, afterMinutes: 10, dailyCount: 2, workDays: 22, hourlyCost: 30000, successRate: 0.95 },
  'launch-calendar': { beforeMinutes: 15, afterMinutes: 3, dailyCount: 10, workDays: 22, hourlyCost: 30000, successRate: 0.85 },
  'market-watch': { beforeMinutes: 40, afterMinutes: 5, dailyCount: 1, workDays: 22, hourlyCost: 30000, successRate: 0.9 },
  'partner-outreach': { beforeMinutes: 20, afterMinutes: 4, dailyCount: 15, workDays: 22, hourlyCost: 30000, successRate: 0.8 },
  'agent-office': { beforeMinutes: 10, afterMinutes: 2, dailyCount: 12, workDays: 22, hourlyCost: 30000, successRate: 0.85 },
  'partner-landing': { beforeMinutes: 8, afterMinutes: 1, dailyCount: 20, workDays: 22, hourlyCost: 30000, successRate: 0.9 },
};
