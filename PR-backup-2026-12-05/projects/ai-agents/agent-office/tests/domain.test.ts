import { describe, expect, it } from 'vitest';
import {
  agentStatuses, canContinue, contextProjectId, GRAPH_NODES, graphStates, sessionTitle, stepShouldFail, summarize,
  validateInstruction, validatePlanEdit, type RunRecord, type TurnStatus,
} from '../domain';
import { AGENTS, makeSession, makeTurn } from './helpers';

describe('validateInstruction', () => {
  it('앞뒤 공백을 지우고 2~300자만 받는다', () => {
    expect(validateInstruction({ instruction: '  공개 일정  ' })).toEqual({ ok: true, value: '공개 일정' });
    expect(validateInstruction({ instruction: '   ' })).toEqual({ ok: false, errors: { instruction: 'required' } });
    expect(validateInstruction(null)).toEqual({ ok: false, errors: { instruction: 'required' } });
    expect(validateInstruction({ instruction: '가' })).toEqual({ ok: false, errors: { instruction: 'too-short' } });
    expect(validateInstruction({ instruction: '가'.repeat(301) })).toEqual({ ok: false, errors: { instruction: 'too-long' } });
    expect(validateInstruction({ instruction: '가'.repeat(300) }).ok).toBe(true);
  });
});

describe('validatePlanEdit', () => {
  const turn = makeTurn();
  it('후보 안의 프로젝트와, 한 단계 이상 남는 제외 목록만 받는다(중복 제거)', () => {
    expect(validatePlanEdit({ projectId: 'sales-studio', skip: ['step-3', 'step-3'] }, turn)).toEqual({
      ok: true,
      value: { projectId: 'sales-studio', skip: ['step-3'] },
    });
    expect(validatePlanEdit({ projectId: 'schedule-board' }, turn)).toEqual({ ok: true, value: { projectId: 'schedule-board', skip: [] } });
  });
  it('후보 밖 프로젝트·없는 단계·모든 단계 제외는 오류', () => {
    expect(validatePlanEdit({ projectId: 'nope', skip: [] }, turn)).toEqual({ ok: false, errors: { projectId: 'unknown-project' } });
    expect(validatePlanEdit({ projectId: 'sales-studio', skip: ['step-9'] }, turn)).toEqual({ ok: false, errors: { skip: 'unknown-step' } });
    expect(validatePlanEdit({ projectId: 'sales-studio', skip: ['step-1', 'step-2', 'step-3', 'step-4'] }, turn)).toEqual({
      ok: false,
      errors: { skip: 'no-steps' },
    });
  });
});

describe('stepShouldFail (오류 시나리오 규칙 A6)', () => {
  it('정상·빈 시나리오는 실패하지 않는다', () => {
    expect(stepShouldFail('normal', 2, 1, 'qa', 1)).toBe(false);
    expect(stepShouldFail('empty', 2, 1, 'builder', 1)).toBe(false);
  });
  it('두 번째 단계의 1차 시도만 실패하고, 짝수 번째 실행은 QA 의 모든 시도가 실패한다', () => {
    expect(stepShouldFail('error', 1, 1, 'builder', 1)).toBe(true);
    expect(stepShouldFail('error', 1, 1, 'builder', 2)).toBe(false);
    expect(stepShouldFail('error', 1, 0, 'analyst', 1)).toBe(false);
    expect(stepShouldFail('error', 1, 2, 'qa', 1)).toBe(false);
    expect(stepShouldFail('error', 2, 2, 'qa', 1)).toBe(true);
    expect(stepShouldFail('error', 2, 2, 'qa', 2)).toBe(true);
    expect(stepShouldFail('error', 3, 2, 'qa', 1)).toBe(false);
  });
});

const failedRun: RunRecord = {
  runSeq: 2,
  status: 'failed',
  startedAt: '2026-07-01T09:00:00.000Z',
  steps: [
    { stepId: 'step-1', status: 'success', attempts: 1 },
    { stepId: 'step-2', status: 'success', attempts: 2 },
    { stepId: 'step-3', status: 'failed', attempts: 2, error: 'SIMULATED_TOOL_ERROR' },
    { stepId: 'step-4', status: 'cancelled', attempts: 0 },
  ],
};

describe('agentStatuses', () => {
  it('턴이 없으면 모두 idle', () => {
    expect(Object.values(agentStatuses(AGENTS, null, null))).toEqual(['idle', 'idle', 'idle', 'idle']);
  });
  it('승인 대기 계획의 담당자는 waiting, 제외된 단계의 담당자는 idle', () => {
    const turn = makeTurn();
    turn.plan[2].skipped = true;
    expect(agentStatuses(AGENTS, turn, null)).toEqual({
      'agent-analyst': 'waiting',
      'agent-builder': 'waiting',
      'agent-qa': 'idle',
      'agent-reporter': 'waiting',
    });
  });
  it('실시간으로 실행·재시도 중인 단계의 담당자는 working, 끝난 job 은 반영하지 않는다', () => {
    const turn = makeTurn({ status: 'running' });
    expect(agentStatuses(AGENTS, turn, { jobId: 'turn-001-step-2', status: 'retrying', attempts: 1 })['agent-builder']).toBe('working');
    expect(Object.values(agentStatuses(AGENTS, turn, { jobId: 'turn-001-step-2', status: 'success', attempts: 1 }))).toEqual([
      'idle', 'idle', 'idle', 'idle',
    ]);
  });
  it('실패한 턴은 실패한 단계의 담당자가 error', () => {
    expect(agentStatuses(AGENTS, makeTurn({ status: 'failed', runs: [failedRun] }), null)['agent-qa']).toBe('error');
  });
});

describe('graphStates', () => {
  const row = (status: TurnStatus | null) => {
    const states = graphStates(status ? makeTurn({ status }) : null);
    return GRAPH_NODES.map((n) => states[n]).join(' ');
  };
  it('턴 상태별 노드 상태(지시·라우터·대상·배정·승인·실행·결과)', () => {
    expect(row(null)).toBe('pending pending pending pending pending pending pending');
    expect(row('no-match')).toBe('done failed pending pending pending pending pending');
    expect(row('planned')).toBe('done done done done active pending pending');
    expect(row('rejected')).toBe('done done done done failed pending pending');
    expect(row('approved')).toBe('done done done done done pending pending');
    expect(row('running')).toBe('done done done done done active pending');
    expect(row('failed')).toBe('done done done done done failed pending');
    expect(row('done')).toBe('done done done done done done done');
  });
});

describe('세션 헬퍼', () => {
  it('sessionTitle 은 40자를 넘으면 39자 + 말줄임표', () => {
    expect(sessionTitle('가'.repeat(40))).toBe('가'.repeat(40));
    expect(sessionTitle('가'.repeat(41))).toBe(`${'가'.repeat(39)}…`);
  });
  it('canContinue: 승인 대기·승인됨·실행 중이면 이어 지시할 수 없다', () => {
    const can = (status: TurnStatus) => canContinue(makeSession([makeTurn({ status })]));
    expect((['planned', 'approved', 'running'] as TurnStatus[]).map(can)).toEqual([false, false, false]);
    expect((['no-match', 'rejected', 'done', 'failed'] as TurnStatus[]).map(can)).toEqual([true, true, true, true]);
  });
  it('contextProjectId 는 가장 최근 대상, summarize 는 목록용 요약', () => {
    const s = makeSession([makeTurn({ status: 'done' }), makeTurn({ id: 'turn-002', status: 'no-match', project: null, plan: [] })]);
    expect(contextProjectId(s)).toBe('schedule-board');
    expect(summarize(s)).toEqual({ id: 'ses-001', title: s.title, updatedAt: s.updatedAt, turns: 2, status: 'no-match' });
    expect(contextProjectId(makeSession([makeTurn({ status: 'no-match', project: null })]))).toBeNull();
  });
});
