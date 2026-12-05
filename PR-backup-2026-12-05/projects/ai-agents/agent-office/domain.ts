import type { JobStatus } from '@shared/engine/job-runner';
import type { Scenario } from '@synthetic/scenarios';

/** 데모 id = manifest id = IndexedDB 네임스페이스 = Mock API 접두어(키트 규칙 1). */
export const AO_ID = 'agent-office';
export const API = `/api/${AO_ID}`;
/** 핸들러 상태 키와 JobRunner 실행 이력 키. 키트 전용 키(`demo-kit:meta`)와 겹치지 않는다. */
export const STATE_KEY = 'state';
export const RUN_HISTORY_KEY = 'step-runs';
/** 단계 하나가 실패하면 다시 시도하는 횟수(시도는 최대 2번). */
export const MAX_STEP_RETRIES = 1;
export const INSTRUCTION_MAX = 300;

export const ROLES = ['analyst', 'builder', 'qa', 'reporter'] as const;
export type Role = (typeof ROLES)[number];
export const TOOLS = ['read_manifest', 'edit_files', 'run_tests', 'review_checklist', 'write_report'] as const;
export type Tool = (typeof TOOLS)[number];
export type AgentStatus = 'idle' | 'working' | 'waiting' | 'error';
export const SAMPLE_KEYS = ['schedule', 'revenue', 'monitor', 'outreach', 'agents', 'landing', 'nomatch'] as const;
export type SampleKey = (typeof SAMPLE_KEYS)[number];

export interface Agent { id: string; role: Role; letter: string; desk: number; palette: number }

/** 라우팅 후보 = manifest 하나를 검색용으로 줄인 것(router.ts 의 toCandidate). */
export interface ProjectCandidate {
  id: string;
  title: { ko: string; en: string };
  category: string;
  secondaryCategories: string[];
  stack: string[];
  /** 제목·요약·기능 이름(ko·en)을 이어 붙인 검색 글자. */
  text: string;
  featureCount: number;
  automationCount: number;
  tests: { unit: number; e2e: number } | null;
}

export interface ScoreBreakdown { keyword: number; category: number; stack: number; context: number }
export interface RankedCandidate { id: string; title: { ko: string; en: string }; score: number; breakdown: ScoreBreakdown; matched: string[] }
export interface RouteResult { ranked: RankedCandidate[]; selectedId: string | null; intents: string[] }

export interface PlanStep { id: string; role: Role; agentId: string; tool: Tool; skipped: boolean }
export type StepStatus = 'pending' | 'success' | 'failed' | 'skipped' | 'cancelled';
export interface ToolOutput { tool: Tool; vars: Record<string, number> }
export interface StepRecord { stepId: string; status: StepStatus; attempts: number; output?: ToolOutput; error?: string }
export type RunStatus = 'running' | 'success' | 'failed';
export interface RunRecord { runSeq: number; status: RunStatus; steps: StepRecord[]; startedAt: string; finishedAt?: string }
export type TurnStatus = 'no-match' | 'planned' | 'approved' | 'rejected' | 'running' | 'done' | 'failed';
export interface Summary { projectId: string; completed: number; total: number; outputs: ToolOutput[] }

export interface Turn {
  id: string;
  instruction: string;
  createdAt: string;
  status: TurnStatus;
  route: RouteResult;
  /** 선정(또는 사람이 고른) 대상의 스냅샷. 대상 없음이면 null. */
  project: ProjectCandidate | null;
  plan: PlanStep[];
  edited: boolean;
  runs: RunRecord[];
  summary?: Summary;
}
export interface Session { id: string; title: string; createdAt: string; updatedAt: string; turns: Turn[] }
export interface SessionSummary { id: string; title: string; updatedAt: string; turns: number; status: TurnStatus }
export interface SampleInstruction { key: SampleKey; vars: Record<string, string> }
export interface OfficeData { agents: Agent[]; sessions: SessionSummary[]; samples: SampleInstruction[]; candidates: number }
export interface AoState {
  seed: number;
  scenario: Scenario;
  seq: { session: number; turn: number; run: number };
  sessions: Session[];
  firstLoadFailed: boolean;
}

/** 화면의 JobRunner 가 알려 주는 진행 중 단계(job id = `<turn id>-<step id>`). */
export interface LiveStep { jobId: string; status: JobStatus; attempts: number }
export const jobIdOf = (turnId: string, stepId: string): string => `${turnId}-${stepId}`;

export type FieldErrors<K extends string> = Partial<Record<K, string>>;
export type Validation<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };
export interface PlanEdit { projectId: string; skip: string[] }

export const pad3 = (n: number): string => String(n).padStart(3, '0');

export function validateInstruction(body: unknown): Validation<string, 'instruction'> {
  const raw = (body as { instruction?: unknown } | null | undefined)?.instruction;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') return { ok: false, errors: { instruction: 'required' } };
  if (text.length < 2) return { ok: false, errors: { instruction: 'too-short' } };
  if (text.length > INSTRUCTION_MAX) return { ok: false, errors: { instruction: 'too-long' } };
  return { ok: true, value: text };
}

/** 계획 수정: 대상은 라우팅 후보(ranked) 안에서만, 제외 단계는 계획에 있는 것만, 최소 한 단계는 남긴다. */
export function validatePlanEdit(body: unknown, turn: Pick<Turn, 'route' | 'plan'>): Validation<PlanEdit, 'projectId' | 'skip'> {
  const b = (body ?? {}) as { projectId?: unknown; skip?: unknown };
  const errors: FieldErrors<'projectId' | 'skip'> = {};
  const projectId = typeof b.projectId === 'string' ? b.projectId : '';
  if (!turn.route.ranked.some((r) => r.id === projectId)) errors.projectId = 'unknown-project';
  const skip = [...new Set(Array.isArray(b.skip) ? b.skip.filter((x): x is string => typeof x === 'string') : [])];
  const stepIds = new Set(turn.plan.map((p) => p.id));
  if (skip.some((id) => !stepIds.has(id))) errors.skip = 'unknown-step';
  else if (skip.length >= stepIds.size) errors.skip = 'no-steps';
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { projectId, skip } };
}

/**
 * 오류 시나리오(결정적, 결정 A6): 모든 실행에서 두 번째로 실행하는 단계(activeIndex 1)의 1차 시도가 실패하고
 * (자동 재시도로 회복), 짝수 번째 실행(runSeq)은 QA 단계의 모든 시도가 실패해 실행 전체가 실패한다.
 */
export function stepShouldFail(scenario: Scenario, runSeq: number, activeIndex: number, role: Role, attempt: number): boolean {
  if (scenario !== 'error') return false;
  if (runSeq % 2 === 0 && role === 'qa') return true;
  return activeIndex === 1 && attempt === 1;
}

const LIVE_STATUSES: readonly JobStatus[] = ['queued', 'running', 'retrying'];

/** 에이전트별 상태: 승인 대기 계획 담당 = waiting, 진행 중 job 담당 = working, 실패한 턴의 실패 단계 담당 = error. */
export function agentStatuses(agents: readonly Agent[], turn: Turn | null, live: LiveStep | null): Record<string, AgentStatus> {
  const out: Record<string, AgentStatus> = Object.fromEntries(agents.map((a) => [a.id, 'idle' as AgentStatus]));
  if (!turn) return out;
  if (turn.status === 'planned') for (const p of turn.plan) if (!p.skipped) out[p.agentId] = 'waiting';
  const last = turn.runs[turn.runs.length - 1];
  if (turn.status === 'failed' && last) {
    const failed = last.steps.find((s) => s.status === 'failed');
    const step = failed ? turn.plan.find((p) => p.id === failed.stepId) : undefined;
    if (step) out[step.agentId] = 'error';
  }
  if (live && LIVE_STATUSES.includes(live.status)) {
    const step = turn.plan.find((p) => jobIdOf(turn.id, p.id) === live.jobId);
    if (step) out[step.agentId] = 'working';
  }
  return out;
}

export const GRAPH_NODES = ['instruction', 'router', 'project', 'agents', 'approval', 'execution', 'result'] as const;
export type GraphNode = (typeof GRAPH_NODES)[number];
export type NodeState = 'pending' | 'active' | 'done' | 'failed';

/** 오케스트레이션 그래프 노드 상태(마지막 턴 기준). */
export function graphStates(turn: Turn | null): Record<GraphNode, NodeState> {
  const out = Object.fromEntries(GRAPH_NODES.map((n) => [n, 'pending'])) as Record<GraphNode, NodeState>;
  if (!turn) return out;
  const doneUpTo = (count: number) => {
    for (const n of GRAPH_NODES.slice(0, count)) out[n] = 'done';
  };
  switch (turn.status) {
    case 'no-match':
      out.instruction = 'done';
      out.router = 'failed';
      break;
    case 'planned':
      doneUpTo(4);
      out.approval = 'active';
      break;
    case 'rejected':
      doneUpTo(4);
      out.approval = 'failed';
      break;
    case 'approved':
      doneUpTo(5);
      break;
    case 'running':
      doneUpTo(5);
      out.execution = 'active';
      break;
    case 'failed':
      doneUpTo(5);
      out.execution = 'failed';
      break;
    case 'done':
      doneUpTo(GRAPH_NODES.length);
      break;
  }
  return out;
}

export function sessionTitle(instruction: string): string {
  return instruction.length > 40 ? `${instruction.slice(0, 39)}…` : instruction;
}

export function lastTurn(s: Session): Turn | undefined {
  return s.turns[s.turns.length - 1];
}

const OPEN_TURN: readonly TurnStatus[] = ['planned', 'approved', 'running'];

/** 승인 대기·승인됨·실행 중인 턴이 끝나야 같은 세션에 이어 지시할 수 있다(결정 A4). */
export function canContinue(s: Session): boolean {
  const last = lastTurn(s);
  return !last || !OPEN_TURN.includes(last.status);
}

/** 세션 맥락: 가장 최근에 대상이 있었던 턴의 프로젝트 id. */
export function contextProjectId(s: Session): string | null {
  for (let i = s.turns.length - 1; i >= 0; i--) {
    const p = s.turns[i].project;
    if (p) return p.id;
  }
  return null;
}

export function summarize(s: Session): SessionSummary {
  return { id: s.id, title: s.title, updatedAt: s.updatedAt, turns: s.turns.length, status: lastTurn(s)?.status ?? 'no-match' };
}
