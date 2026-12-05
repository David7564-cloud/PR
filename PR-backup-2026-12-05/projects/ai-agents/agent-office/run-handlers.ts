import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok, type HandlerContext, type MockRequest } from '@shared/mock-api/types';
import { API, MAX_STEP_RETRIES, stepShouldFail, validatePlanEdit, type AoState, type RunRecord, type StepRecord, type Summary, type Turn, type TurnStatus } from './domain';
import { buildRoster } from './generator';
import { buildPlan, runTool, SUMMARY_TASK } from './planner';
import { findSession, findTurn, mutateState, readState, validationError, visibleCandidates, type HandlerEnv } from './state';

const BASE = `${API}/sessions/:id/turns/:turnId`;

function invalidState(status: string): MockApiError {
  return new MockApiError('INVALID_STATE', `처리할 수 없는 상태: ${status}`);
}

/** 마지막 실행이 runSeq 이고 진행 중이어야 한다. */
function currentRun(turn: Turn, runSeq: number): RunRecord {
  const run = turn.runs[turn.runs.length - 1];
  if (!run || run.runSeq !== runSeq || run.status !== 'running') throw new MockApiError('INVALID_STATE', `진행 중인 실행이 아님: ${runSeq}`);
  return run;
}

/** 계획 수정·승인·반려·실행 시작·단계 실행·마무리(결정 A4·A5·A6). */
export function registerRunHandlers(api: MockApi, env: HandlerEnv): void {
  const stamp = () => env.now().toISOString();

  /** 세션·턴을 찾고 상태를 확인한 뒤 fn 을 적용하고, 세션 갱신 시각을 바꿔 저장한다. */
  const onTurn = <T>(ctx: HandlerContext, req: MockRequest, allowed: readonly TurnStatus[], fn: (turn: Turn, s: AoState) => T): Promise<T> =>
    mutateState(ctx, (s) => {
      const session = findSession(s, req.params.id);
      const turn = findTurn(session, req.params.turnId);
      if (!allowed.includes(turn.status)) throw invalidState(turn.status);
      const result = fn(turn, s);
      session.updatedAt = stamp();
      return result;
    });

  api.register(`PUT ${BASE}/plan`, (req, ctx) =>
    onTurn(ctx, req, ['planned'], (turn) => {
      const v = validatePlanEdit(req.body, turn);
      if (!v.ok) throw validationError(v.errors);
      const candidate = visibleCandidates(ctx, env).find((c) => c.id === v.value.projectId);
      if (!candidate) throw validationError({ projectId: 'unknown-project' });
      turn.project = candidate;
      turn.plan = buildPlan(buildRoster(ctx.seed), candidate).map((p) => ({ ...p, skipped: v.value.skip.includes(p.id) }));
      turn.edited = true;
      return ok(turn);
    }),
  );

  api.register(`POST ${BASE}/approve`, (req, ctx) =>
    onTurn(ctx, req, ['planned'], (turn) => {
      turn.status = 'approved';
      return ok(turn);
    }),
  );

  api.register(`POST ${BASE}/reject`, (req, ctx) =>
    onTurn(ctx, req, ['planned'], (turn) => {
      turn.status = 'rejected';
      return ok(turn);
    }),
  );

  // 실패한 턴의 "다시 실행"과, 끝나지 않은 실행(새로고침·요청 실패)의 재시작도 여기로 온다.
  api.register(`POST ${BASE}/run`, (req, ctx) =>
    onTurn(ctx, req, ['approved', 'failed', 'running'], (turn, s) => {
      const prev = turn.runs[turn.runs.length - 1];
      if (prev && prev.status === 'running') {
        prev.status = 'failed';
        prev.finishedAt = stamp();
        for (const x of prev.steps) if (x.status === 'pending') x.status = 'cancelled';
      }
      s.seq.run += 1;
      const run: RunRecord = {
        runSeq: s.seq.run,
        status: 'running',
        startedAt: stamp(),
        steps: turn.plan.map((p) => ({ stepId: p.id, status: p.skipped ? 'skipped' : 'pending', attempts: 0 })),
      };
      turn.runs.push(run);
      turn.status = 'running';
      return ok(run);
    }),
  );

  api.register(`POST ${BASE}/steps/:stepId`, async (req, ctx) => {
    const body = (req.body ?? {}) as { runSeq?: unknown; attempt?: unknown };
    const runSeq = Number(body.runSeq);
    const attempt = Number(body.attempt);
    if (!Number.isInteger(runSeq) || runSeq < 1 || !Number.isInteger(attempt) || attempt < 1) {
      throw new MockApiError('VALIDATION', 'runSeq:required,attempt:required');
    }
    // 실패한 시도도 기록해야 하므로, 실패는 저장한 뒤에 던진다(mutateState 는 fn 이 던지면 저장하지 않는다).
    const result = await onTurn(ctx, req, ['running'], (turn): { failed: boolean; rec: StepRecord } => {
      const run = currentRun(turn, runSeq);
      const active = turn.plan.filter((p) => !p.skipped);
      const index = active.findIndex((p) => p.id === req.params.stepId);
      if (index < 0) throw new MockApiError('NOT_FOUND', `단계 없음: ${req.params.stepId}`);
      const step = active[index];
      const recOf = (id: string) => {
        const r = run.steps.find((x) => x.stepId === id);
        if (!r) throw new MockApiError('NOT_FOUND', `단계 기록 없음: ${id}`);
        return r;
      };
      const rec = recOf(step.id);
      if (rec.status !== 'pending' && rec.status !== 'failed') throw invalidState(rec.status);
      if (active.slice(0, index).some((p) => recOf(p.id).status !== 'success')) {
        throw new MockApiError('INVALID_STATE', '앞 단계가 끝나지 않았습니다');
      }
      if (!turn.project) throw invalidState(turn.status);
      rec.attempts = attempt;
      if (stepShouldFail(ctx.scenario, runSeq, index, step.role, attempt)) {
        rec.status = 'failed';
        rec.error = 'SIMULATED_TOOL_ERROR';
        return { failed: true, rec };
      }
      rec.status = 'success';
      delete rec.error;
      rec.output = runTool(step.tool, turn.project, ctx.seed, `${turn.id}-${step.id}`);
      return { failed: false, rec };
    });
    if (result.failed) throw new MockApiError('SIMULATED_TOOL_ERROR', '오류 시나리오: 가상 도구 호출 실패');
    return ok(result.rec);
  });

  // LLM 지연 동안 저장소를 잠그지 않도록 읽기 → 요약(MockLLM) → 쓰기 세 단계로 나눈다.
  // failedStep: 화면의 JobRunner 가 끝내 실패한 단계. 라우터 타임아웃은 핸들러 전에 나므로 그 단계는 pending 으로 남아 있을 수 있다.
  api.register(`POST ${BASE}/finish`, async (req, ctx) => {
    const body = (req.body ?? {}) as { runSeq?: unknown; failedStep?: unknown };
    const runSeq = Number(body.runSeq);
    const failedStep = parseFailedStep(body.failedStep);
    const peek = await readState(ctx, (s) => {
      const turn = findTurn(findSession(s, req.params.id), req.params.turnId);
      if (turn.status !== 'running') throw invalidState(turn.status);
      const run = currentRun(turn, runSeq);
      if (failedStep) checkFailedStep(run, failedStep);
      return { projectId: turn.project?.id ?? '', run };
    });
    const succeeded = !failedStep && peek.run.steps.every((x) => x.status === 'success' || x.status === 'skipped');
    const summary = succeeded
      ? ((await env.llm.complete({ task: SUMMARY_TASK, input: peek.projectId, context: { run: peek.run } })).data as Summary)
      : undefined;
    return onTurn(ctx, req, ['running'], (turn) => {
      const run = currentRun(turn, runSeq);
      run.finishedAt = stamp();
      if (summary) {
        run.status = 'success';
        turn.status = 'done';
        turn.summary = summary;
      } else {
        if (failedStep) {
          const rec = checkFailedStep(run, failedStep);
          rec.status = 'failed';
          rec.attempts = Math.max(rec.attempts, failedStep.attempts);
          rec.error = failedStep.error;
        }
        run.status = 'failed';
        turn.status = 'failed';
        for (const x of run.steps) if (x.status === 'pending') x.status = 'cancelled';
      }
      return ok(run);
    });
  });
}

interface FailedStep { stepId: string; attempts: number; error: string }
/** 오류 코드 형식(대문자·밑줄)만 받는다. 핸들러·예외 메시지는 저장하지 않는다. */
const ERROR_CODE = /^[A-Z][A-Z_]{0,39}$/;

function parseFailedStep(raw: unknown): FailedStep | null {
  if (raw === undefined || raw === null) return null;
  const f = raw as { stepId?: unknown; attempts?: unknown; error?: unknown };
  const ok =
    typeof f.stepId === 'string' &&
    typeof f.attempts === 'number' &&
    Number.isInteger(f.attempts) &&
    f.attempts >= 1 &&
    f.attempts <= MAX_STEP_RETRIES + 1 &&
    typeof f.error === 'string' &&
    ERROR_CODE.test(f.error);
  if (!ok) throw new MockApiError('VALIDATION', 'failedStep:invalid');
  return { stepId: f.stepId as string, attempts: f.attempts as number, error: f.error as string };
}

/** 실패 단계는 이 실행의 단계이고 아직 끝나지 않았어야(pending·failed) 한다. */
function checkFailedStep(run: RunRecord, f: FailedStep): StepRecord {
  const rec = run.steps.find((x) => x.stepId === f.stepId);
  if (!rec) throw new MockApiError('VALIDATION', 'failedStep:unknown-step');
  if (rec.status !== 'pending' && rec.status !== 'failed') throw new MockApiError('VALIDATION', 'failedStep:already-done');
  return rec;
}
