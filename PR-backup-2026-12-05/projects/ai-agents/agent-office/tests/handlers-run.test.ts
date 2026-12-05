import { describe, expect, it } from 'vitest';
import { API, type RunRecord, type Session, type StepRecord, type Turn } from '../domain';
import { createAgentOfficeLLM } from '../handlers';
import { runAll, setup, turnPath } from './api-helpers';
import { SCHEDULE } from './helpers';

/** 일정 보드 지시로 승인 대기 턴을 하나 만든 상태. */
async function planned(scenario: 'normal' | 'error' = 'normal') {
  const ctx = setup(scenario);
  const s = await ctx.call<Session>(`POST ${API}/sessions`, { instruction: SCHEDULE });
  const turn = s.turns[0];
  const getTurn = async (): Promise<Turn> => (await ctx.call<Session>(`GET ${API}/sessions/${s.id}`)).turns[0];
  return { ...ctx, sessionId: s.id, turn, base: turnPath(s.id, turn.id), getTurn };
}

describe('승인 → 실행 → 결과', () => {
  it('승인하면 단계 4개를 차례로 실행하고, 마무리하면 결과 요약을 남긴다', async () => {
    const { call, base, turn, getTurn } = await planned();
    expect((await call<Turn>(`POST ${base}/approve`)).status).toBe('approved');
    expect((await runAll(call, base, turn.plan)).status).toBe('success');
    const done = await getTurn();
    expect(done.status).toBe('done');
    expect(done.runs[0].steps.map((x) => [x.status, x.attempts])).toEqual([['success', 1], ['success', 1], ['success', 1], ['success', 1]]);
    expect(done.summary).toMatchObject({ projectId: 'schedule-board', completed: 4, total: 4 });
    expect(done.summary?.outputs[0]).toEqual({ tool: 'read_manifest', vars: { features: 10, automations: 3 } });
    expect(done.summary?.outputs[2]).toEqual({ tool: 'run_tests', vars: { unit: 40, e2e: 8 } });
  });
  it('반려하면 승인·실행할 수 없다', async () => {
    const { call, base } = await planned();
    expect((await call<Turn>(`POST ${base}/reject`)).status).toBe('rejected');
    await expect(call(`POST ${base}/approve`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${base}/run`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
  it('MockLLM 작업 3개(라우팅·계획·요약)가 등록되어 있다', () => {
    expect(createAgentOfficeLLM(42).tasks()).toEqual(['agent-office.plan', 'agent-office.route', 'agent-office.summary']);
  });
});

describe('계획 수정', () => {
  it('대상 변경·QA 제외: 제외 단계는 skipped 로 남고 요약은 3/3', async () => {
    const { call, base, getTurn } = await planned();
    const edited = await call<Turn>(`PUT ${base}/plan`, { projectId: 'sales-studio', skip: ['step-3'] });
    expect(edited).toMatchObject({ edited: true, project: { id: 'sales-studio' } });
    expect(edited.plan[2]).toMatchObject({ id: 'step-3', tool: 'review_checklist', skipped: true });
    await call(`POST ${base}/approve`);
    expect((await runAll(call, base, edited.plan)).status).toBe('success');
    const done = await getTurn();
    expect(done.runs[0].steps.map((x) => x.status)).toEqual(['success', 'success', 'skipped', 'success']);
    expect(done.summary).toMatchObject({ projectId: 'sales-studio', completed: 3, total: 3 });
  });
  it('검증·상태: 후보 밖 대상, 모든 단계 제외, 승인 뒤 수정은 거부', async () => {
    const { call, base } = await planned();
    await expect(call(`PUT ${base}/plan`, { projectId: 'nope', skip: [] })).rejects.toMatchObject({ code: 'VALIDATION', message: 'projectId:unknown-project' });
    await expect(call(`PUT ${base}/plan`, { projectId: 'sales-studio', skip: ['step-1', 'step-2', 'step-3', 'step-4'] })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'skip:no-steps',
    });
    await call(`POST ${base}/approve`);
    await expect(call(`PUT ${base}/plan`, { projectId: 'sales-studio', skip: [] })).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});

describe('단계 실행 규칙', () => {
  it('입력·단계 순서·실행 번호를 지킨다', async () => {
    const { call, base } = await planned();
    await call(`POST ${base}/approve`);
    expect((await call<RunRecord>(`POST ${base}/run`)).runSeq).toBe(1);
    await expect(call(`POST ${base}/steps/step-1`, {})).rejects.toMatchObject({ code: 'VALIDATION', message: 'runSeq:required,attempt:required' });
    await expect(call(`POST ${base}/steps/step-2`, { runSeq: 1, attempt: 1 })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${base}/steps/step-1`, { runSeq: 9, attempt: 1 })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${base}/steps/step-9`, { runSeq: 1, attempt: 1 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const rec = await call<StepRecord>(`POST ${base}/steps/step-1`, { runSeq: 1, attempt: 1 });
    expect(rec).toMatchObject({ stepId: 'step-1', status: 'success', attempts: 1, output: { tool: 'read_manifest' } });
  });
  it('끝나지 않은 실행을 다시 시작하면 이전 실행은 실패·중단 처리한다', async () => {
    const { call, base, getTurn } = await planned();
    await call(`POST ${base}/approve`);
    await call(`POST ${base}/run`);
    await call(`POST ${base}/steps/step-1`, { runSeq: 1, attempt: 1 });
    expect((await call<RunRecord>(`POST ${base}/run`)).runSeq).toBe(2);
    const turn = await getTurn();
    expect(turn.runs.map((r) => [r.runSeq, r.status, r.steps.map((x) => x.status).join(',')])).toEqual([
      [1, 'failed', 'success,cancelled,cancelled,cancelled'],
      [2, 'running', 'pending,pending,pending,pending'],
    ]);
  });
});

describe('오류 시나리오(A6)', () => {
  it('1차 실행은 2단계 재시도 후 성공, 2차 실행은 QA 전체 실패, 다시 실행하면 성공', async () => {
    const first = await planned('error');
    const { call } = first;
    await call(`POST ${first.base}/approve`);
    expect((await call<RunRecord>(`POST ${first.base}/run`)).runSeq).toBe(1);
    await call(`POST ${first.base}/steps/step-1`, { runSeq: 1, attempt: 1 });
    await expect(call(`POST ${first.base}/steps/step-2`, { runSeq: 1, attempt: 1 })).rejects.toMatchObject({ code: 'SIMULATED_TOOL_ERROR' });
    await call(`POST ${first.base}/steps/step-2`, { runSeq: 1, attempt: 2 });
    await call(`POST ${first.base}/steps/step-3`, { runSeq: 1, attempt: 1 });
    await call(`POST ${first.base}/steps/step-4`, { runSeq: 1, attempt: 1 });
    expect((await call<RunRecord>(`POST ${first.base}/finish`, { runSeq: 1 })).status).toBe('success');
    expect((await first.getTurn()).runs[0].steps[1].attempts).toBe(2);

    const s2 = await call<Session>(`POST ${API}/sessions`, { instruction: SCHEDULE });
    const base2 = turnPath(s2.id, s2.turns[0].id);
    const getTurn2 = async () => (await call<Session>(`GET ${API}/sessions/${s2.id}`)).turns[0];
    await call(`POST ${base2}/approve`);
    expect((await runAll(call, base2, s2.turns[0].plan)).status).toBe('failed');
    let turn = await getTurn2();
    expect(turn.status).toBe('failed');
    expect(turn.runs[0].steps.map((x) => [x.status, x.attempts])).toEqual([['success', 1], ['success', 2], ['failed', 2], ['cancelled', 0]]);
    expect(turn.runs[0].steps[2].error).toBe('SIMULATED_TOOL_ERROR');
    expect((await runAll(call, base2, s2.turns[0].plan)).status).toBe('success');
    turn = await getTurn2();
    expect(turn.status).toBe('done');
    expect(turn.runs.map((r) => [r.runSeq, r.status])).toEqual([[2, 'failed'], [3, 'success']]);
  });
});

describe('마무리에 실패 단계 알리기(시도가 모두 타임아웃이라 핸들러가 기록하지 못한 단계)', () => {
  it('실패 단계·시도 수·오류 코드를 받으면 그 단계를 실패로 기록하고 나머지는 중단', async () => {
    const { call, base, getTurn } = await planned();
    await call(`POST ${base}/approve`);
    await call(`POST ${base}/run`);
    await call(`POST ${base}/steps/step-1`, { runSeq: 1, attempt: 1 });
    // step-2 의 두 시도는 라우터에서 타임아웃 → 핸들러에 닿지 않아 pending 그대로
    const finished = await call<RunRecord>(`POST ${base}/finish`, { runSeq: 1, failedStep: { stepId: 'step-2', attempts: 2, error: 'SIMULATED_TIMEOUT' } });
    expect(finished.status).toBe('failed');
    const turn = await getTurn();
    expect(turn.status).toBe('failed');
    expect(turn.runs[0].steps.map((x) => [x.status, x.attempts, x.error ?? null])).toEqual([
      ['success', 1, null],
      ['failed', 2, 'SIMULATED_TIMEOUT'],
      ['cancelled', 0, null],
      ['cancelled', 0, null],
    ]);
  });
  it('실패 단계는 이 실행에 있고 아직 끝나지 않았어야 하며, 코드는 오류 코드 형식만', async () => {
    const { call, base, getTurn } = await planned();
    await call(`POST ${base}/approve`);
    await call(`POST ${base}/run`);
    await call(`POST ${base}/steps/step-1`, { runSeq: 1, attempt: 1 });
    const bad = (failedStep: unknown) => call(`POST ${base}/finish`, { runSeq: 1, failedStep });
    await expect(bad({ stepId: 'step-9', attempts: 2, error: 'SIMULATED_TIMEOUT' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'failedStep:unknown-step' });
    await expect(bad({ stepId: 'step-1', attempts: 2, error: 'SIMULATED_TIMEOUT' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'failedStep:already-done' });
    await expect(bad({ stepId: 'step-2', attempts: 0, error: 'SIMULATED_TIMEOUT' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'failedStep:invalid' });
    await expect(bad({ stepId: 'step-2', attempts: 2, error: 'step failed: boom' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'failedStep:invalid' });
    // 거부된 요청은 아무것도 바꾸지 않는다
    expect((await getTurn()).runs[0].status).toBe('running');
  });
});
