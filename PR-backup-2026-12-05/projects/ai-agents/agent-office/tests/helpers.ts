import type { Agent, ProjectCandidate, Role, Session, Tool, Turn } from '../domain';

export const NOW = new Date('2026-07-01T09:00:00.000Z');
export const noSleep = async (): Promise<void> => {};
export const FAST_API = { latencyMs: [0, 0] as [number, number], sleep: noSleep, errorRate: 0 };
export const FAST_LLM = { latencyMs: [0, 0] as [number, number], sleep: noSleep };

/** 일정 보드로 가야 하는 지시(점수 13), 맥락만 있는 이어 지시, 아무 데도 안 맞는 지시. */
export const SCHEDULE = '공개 일정 보드에서 마감 임박 카드를 정리해 줘';
export const FOLLOW_UP = '이어서 결과 보고서 써 줘';
export const LUNCH = '오늘 점심 메뉴를 추천해 줘';

function fixture(
  id: string, category: string, secondaryCategories: string[], stack: string[], ko: string, en: string, words: string,
  featureCount: number, automationCount: number, tests: ProjectCandidate['tests'],
): ProjectCandidate {
  return { id, title: { ko, en }, category, secondaryCategories, stack, text: `${ko} ${en} ${words}`, featureCount, automationCount, tests };
}

export const CANDIDATES: ProjectCandidate[] = [
  fixture('schedule-board', 'business-ops', ['content-automation'], ['React', 'IndexedDB'], '일정 보드', 'Schedule board',
    '공개 일정 칸반 캘린더 마감 카드 release schedule kanban calendar card', 10, 3, { unit: 40, e2e: 8 }),
  fixture('sales-studio', 'analytics', [], ['React', 'SVG'], '매출 분석', 'Sales studio',
    '매출 추이 점유율 대시보드 revenue trend share dashboard', 8, 2, null),
  fixture('agent-desk', 'ai-agents', ['ai-workflow'], ['React', 'Playwright'], '에이전트 작업', 'Agent desk',
    '에이전트 세션 라우팅 승인 agent session routing approval', 9, 3, { unit: 30, e2e: 6 }),
];

/** 자리(desk) 순서 = 역할 순서인 고정 명단. 생성기 결과(buildRoster)와 무관하다. */
export const AGENTS: Agent[] = [
  { id: 'agent-analyst', role: 'analyst', letter: 'A', desk: 0, palette: 0 },
  { id: 'agent-builder', role: 'builder', letter: 'B', desk: 1, palette: 1 },
  { id: 'agent-qa', role: 'qa', letter: 'C', desk: 2, palette: 2 },
  { id: 'agent-reporter', role: 'reporter', letter: 'D', desk: 3, palette: 3 },
];

const ROLE_TOOLS: [Role, Tool][] = [['analyst', 'read_manifest'], ['builder', 'edit_files'], ['qa', 'run_tests'], ['reporter', 'write_report']];

/** 일정 보드를 대상으로 승인 대기 중인 턴. 후보 순위는 CANDIDATES 순서(점수 10·9·8). */
export function makeTurn(over: Partial<Turn> = {}): Turn {
  return {
    id: 'turn-001',
    instruction: SCHEDULE,
    createdAt: NOW.toISOString(),
    status: 'planned',
    route: {
      ranked: CANDIDATES.map((c, i) => ({ id: c.id, title: c.title, score: 10 - i, breakdown: { keyword: 0, category: 0, stack: 0, context: 0 }, matched: [] })),
      selectedId: 'schedule-board',
      intents: ['business-ops'],
    },
    project: CANDIDATES[0],
    plan: ROLE_TOOLS.map(([role, tool], i) => ({ id: `step-${i + 1}`, role, agentId: `agent-${role}`, tool, skipped: false })),
    edited: false,
    runs: [],
    ...over,
  };
}

export function makeSession(turns: Turn[] = [makeTurn()]): Session {
  return { id: 'ses-001', title: SCHEDULE, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), turns };
}
