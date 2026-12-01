import { createRandom, hashSeed } from '@synthetic/prng';
import { ROLES, type Agent, type PlanStep, type ProjectCandidate, type Role, type RunRecord, type Summary, type Tool, type ToolOutput } from './domain';

/** MockLLM task 이름. 규칙 본체는 buildPlan·buildSummary(실제 LLM 호출 없음). */
export const PLAN_TASK = 'agent-office.plan';
export const SUMMARY_TASK = 'agent-office.summary';

/** 역할별 도구(결정 A3). QA 는 manifest 에 테스트 기록이 있으면 그 기록을 읽고, 없으면 점검표를 본다. */
export function toolFor(role: Role, candidate: Pick<ProjectCandidate, 'tests'>): Tool {
  switch (role) {
    case 'analyst':
      return 'read_manifest';
    case 'builder':
      return 'edit_files';
    case 'qa':
      return candidate.tests ? 'run_tests' : 'review_checklist';
    case 'reporter':
      return 'write_report';
  }
}

/** 역할마다 한 단계. 단계 id 는 대상과 무관하게 step-1..step-4 라 계획 수정 후에도 같다. */
export function buildPlan(agents: readonly Agent[], candidate: Pick<ProjectCandidate, 'tests'>): PlanStep[] {
  return ROLES.map((role, i) => {
    const agent = agents.find((a) => a.role === role);
    if (!agent) throw new Error(`역할 에이전트 없음: ${role}`);
    return { id: `step-${i + 1}`, role, agentId: agent.id, tool: toolFor(role, candidate), skipped: false };
  });
}

/**
 * 가상 도구 호출. 실제 파일·네트워크에 접근하지 않는다.
 * 수치는 대상 manifest 의 값(기능·자동화·테스트 수) 또는 (seed, key) 로 정해지는 난수다.
 */
export function runTool(tool: Tool, candidate: ProjectCandidate, seed: number, key: string): ToolOutput {
  const rng = createRandom(hashSeed(seed, `ao-tool-${key}`));
  switch (tool) {
    case 'read_manifest':
      return { tool, vars: { features: candidate.featureCount, automations: candidate.automationCount } };
    case 'edit_files':
      return { tool, vars: { files: rng.int(2, 6), lines: rng.int(12, 80) } };
    case 'run_tests':
      return { tool, vars: { unit: candidate.tests?.unit ?? 0, e2e: candidate.tests?.e2e ?? 0 } };
    case 'review_checklist':
      return { tool, vars: { items: rng.int(5, 9) } };
    case 'write_report':
      return { tool, vars: { sections: rng.int(3, 5) } };
  }
}

/** 결과 요약: 제외 단계는 빼고, 성공한 단계 수와 그 출력. */
export function buildSummary(projectId: string, run: RunRecord): Summary {
  const active = run.steps.filter((s) => s.status !== 'skipped');
  const done = active.filter((s) => s.status === 'success');
  return { projectId, completed: done.length, total: active.length, outputs: done.flatMap((s) => (s.output ? [s.output] : [])) };
}
