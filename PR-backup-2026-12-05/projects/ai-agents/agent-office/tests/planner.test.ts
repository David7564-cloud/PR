import { describe, expect, it } from 'vitest';
import type { RunRecord } from '../domain';
import { buildPlan, buildSummary, runTool, toolFor } from '../planner';
import { AGENTS, CANDIDATES } from './helpers';

describe('toolFor·buildPlan', () => {
  it('역할 순서대로 4단계, QA 도구는 manifest 의 테스트 기록 유무로 정한다', () => {
    expect(buildPlan(AGENTS, CANDIDATES[0])).toEqual([
      { id: 'step-1', role: 'analyst', agentId: 'agent-analyst', tool: 'read_manifest', skipped: false },
      { id: 'step-2', role: 'builder', agentId: 'agent-builder', tool: 'edit_files', skipped: false },
      { id: 'step-3', role: 'qa', agentId: 'agent-qa', tool: 'run_tests', skipped: false },
      { id: 'step-4', role: 'reporter', agentId: 'agent-reporter', tool: 'write_report', skipped: false },
    ]);
    expect(toolFor('qa', CANDIDATES[1])).toBe('review_checklist');
    expect(buildPlan(AGENTS, CANDIDATES[1])[2].tool).toBe('review_checklist');
  });
  it('역할 에이전트가 빠져 있으면 오류', () => {
    expect(() => buildPlan(AGENTS.slice(0, 3), CANDIDATES[0])).toThrow('역할 에이전트 없음: reporter');
  });
});

describe('runTool', () => {
  it('manifest 값을 읽는 도구는 그 값을 그대로 쓴다', () => {
    expect(runTool('read_manifest', CANDIDATES[0], 42, 'k')).toEqual({ tool: 'read_manifest', vars: { features: 10, automations: 3 } });
    expect(runTool('run_tests', CANDIDATES[0], 42, 'k')).toEqual({ tool: 'run_tests', vars: { unit: 40, e2e: 8 } });
  });
  it('시뮬레이션 수치는 (seed, key) 로 결정적이고 정해진 범위 안', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const edit = runTool('edit_files', CANDIDATES[0], seed, 'turn-001-step-2');
      expect(edit).toEqual(runTool('edit_files', CANDIDATES[0], seed, 'turn-001-step-2'));
      expect(edit.vars.files).toBeGreaterThanOrEqual(2);
      expect(edit.vars.files).toBeLessThanOrEqual(6);
      expect(edit.vars.lines).toBeGreaterThanOrEqual(12);
      expect(edit.vars.lines).toBeLessThanOrEqual(80);
      const items = runTool('review_checklist', CANDIDATES[1], seed, 'k').vars.items;
      expect(items).toBeGreaterThanOrEqual(5);
      expect(items).toBeLessThanOrEqual(9);
      const sections = runTool('write_report', CANDIDATES[0], seed, 'k').vars.sections;
      expect(sections).toBeGreaterThanOrEqual(3);
      expect(sections).toBeLessThanOrEqual(5);
    }
  });
});

describe('buildSummary', () => {
  it('제외 단계는 빼고 성공 단계 수와 출력을 모은다', () => {
    const out = { tool: 'read_manifest' as const, vars: { features: 1, automations: 0 } };
    const run = (statuses: RunRecord['steps']): RunRecord => ({ runSeq: 1, status: 'success', startedAt: '2026-07-01T09:00:00.000Z', steps: statuses });
    expect(
      buildSummary('schedule-board', run([
        { stepId: 'step-1', status: 'success', attempts: 1, output: out },
        { stepId: 'step-2', status: 'skipped', attempts: 0 },
        { stepId: 'step-3', status: 'success', attempts: 2, output: out },
        { stepId: 'step-4', status: 'success', attempts: 1, output: out },
      ])),
    ).toEqual({ projectId: 'schedule-board', completed: 3, total: 3, outputs: [out, out, out] });
    expect(
      buildSummary('schedule-board', run([
        { stepId: 'step-1', status: 'success', attempts: 1, output: out },
        { stepId: 'step-2', status: 'failed', attempts: 2, error: 'SIMULATED_TOOL_ERROR' },
        { stepId: 'step-3', status: 'cancelled', attempts: 0 },
        { stepId: 'step-4', status: 'skipped', attempts: 0 },
      ])),
    ).toEqual({ projectId: 'schedule-board', completed: 1, total: 3, outputs: [out] });
  });
});
