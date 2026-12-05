import { locked } from '@shared/demo-kit/lock';
import { createMockLLM, type LLMProvider, type MockLLM, type MockLLMOptions } from '@shared/engine/llm';
import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok, type HandlerContext } from '@shared/mock-api/types';
import {
  API, canContinue, contextProjectId, pad3, sessionTitle, STATE_KEY, summarize, validateInstruction,
  type Agent, type OfficeData, type PlanStep, type ProjectCandidate, type RouteResult, type RunRecord, type Session, type Turn,
} from './domain';
import { buildRoster, sampleInstructions } from './generator';
import { buildPlan, buildSummary, PLAN_TASK, SUMMARY_TASK } from './planner';
import { ROUTE_TASK, scoreCandidates } from './router';
import { registerRunHandlers } from './run-handlers';
import { findSession, loadState, mutateState, readState, validationError, visibleCandidates, worldFor, type HandlerEnv } from './state';

export { worldFor } from './state';

/** 라우팅·계획·결과 요약 규칙을 등록한 MockLLM. 실제 LLM 호출 없음. */
export function createAgentOfficeLLM(seed: number, opts: Omit<MockLLMOptions, 'seed'> = {}): MockLLM {
  const llm = createMockLLM({ seed, ...opts });
  llm.register(ROUTE_TASK, (req) => {
    const ctx = req.context as { candidates: ProjectCandidate[]; contextId: string | null };
    const result = scoreCandidates(req.input, ctx.candidates, ctx.contextId);
    return { output: JSON.stringify({ selectedId: result.selectedId }), data: result };
  });
  llm.register(PLAN_TASK, (req) => {
    const ctx = req.context as { agents: Agent[]; candidate: ProjectCandidate };
    const plan = buildPlan(ctx.agents, ctx.candidate);
    return { output: JSON.stringify(plan.map((p) => p.tool)), data: plan };
  });
  llm.register(SUMMARY_TASK, (req) => {
    const ctx = req.context as { run: RunRecord };
    const summary = buildSummary(req.input, ctx.run);
    return { output: JSON.stringify(summary), data: summary };
  });
  return llm;
}

export interface AgentOfficeDeps { llm: LLMProvider; candidates: readonly ProjectCandidate[]; now?: () => Date }

const INVALID_CONTINUE = '승인 대기·실행 중인 지시가 있습니다';

/** 라우팅 → 계획(MockLLM). LLM 지연 동안 저장소를 잠그지 않도록 잠금 밖에서 부른다. id 는 저장할 때 붙인다. */
async function planTurn(env: HandlerEnv, ctx: HandlerContext, instruction: string, contextId: string | null, at: string): Promise<Omit<Turn, 'id'>> {
  const candidates = visibleCandidates(ctx, env);
  const route = (await env.llm.complete({ task: ROUTE_TASK, input: instruction, context: { candidates, contextId } })).data as RouteResult;
  const project = candidates.find((c) => c.id === route.selectedId) ?? null;
  const plan = project
    ? ((await env.llm.complete({ task: PLAN_TASK, input: project.id, context: { agents: buildRoster(ctx.seed), candidate: project } })).data as PlanStep[])
    : [];
  return { instruction, createdAt: at, status: project ? 'planned' : 'no-match', route, project, plan, edited: false, runs: [] };
}

/** `/api/agent-office/...` 핸들러 등록. 모두 순수 함수 + 저장소(ctx.store) 만 쓴다. */
export function registerAgentOffice(api: MockApi, deps: AgentOfficeDeps): void {
  const env: HandlerEnv = { llm: deps.llm, candidates: deps.candidates, now: deps.now ?? (() => new Date()) };
  const stamp = () => env.now().toISOString();

  api.register(`GET ${API}/office`, (_req, ctx) =>
    locked(ctx.store, async () => {
      const s = await loadState(ctx);
      if (ctx.scenario === 'error' && !s.firstLoadFailed) {
        s.firstLoadFailed = true;
        await ctx.store.set(STATE_KEY, s);
        throw new MockApiError('SIMULATED_FAILURE', '오류 시나리오: 첫 조회를 일부러 실패시킵니다');
      }
      const data: OfficeData = {
        agents: buildRoster(ctx.seed),
        sessions: s.sessions.map(summarize).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id)),
        samples: sampleInstructions(worldFor(ctx.seed, ctx.scenario)),
        candidates: visibleCandidates(ctx, env).length,
      };
      return ok(data);
    }),
  );

  api.register(`GET ${API}/sessions/:id`, (req, ctx) => readState(ctx, (s) => ok(findSession(s, req.params.id))));

  api.register(`POST ${API}/sessions`, async (req, ctx) => {
    const v = validateInstruction(req.body);
    if (!v.ok) throw validationError(v.errors);
    const at = stamp();
    const draft = await planTurn(env, ctx, v.value, null, at);
    return mutateState(ctx, (s) => {
      s.seq.session += 1;
      s.seq.turn += 1;
      const session: Session = {
        id: `ses-${pad3(s.seq.session)}`,
        title: sessionTitle(v.value),
        createdAt: at,
        updatedAt: at,
        turns: [{ id: `turn-${pad3(s.seq.turn)}`, ...draft }],
      };
      s.sessions.push(session);
      return ok(session);
    });
  });

  api.register(`POST ${API}/sessions/:id/turns`, async (req, ctx) => {
    const v = validateInstruction(req.body);
    if (!v.ok) throw validationError(v.errors);
    const contextId = await readState(ctx, (s) => {
      const session = findSession(s, req.params.id);
      if (!canContinue(session)) throw new MockApiError('INVALID_STATE', INVALID_CONTINUE);
      return contextProjectId(session);
    });
    const at = stamp();
    const draft = await planTurn(env, ctx, v.value, contextId, at);
    return mutateState(ctx, (s) => {
      const session = findSession(s, req.params.id);
      if (!canContinue(session)) throw new MockApiError('INVALID_STATE', INVALID_CONTINUE);
      s.seq.turn += 1;
      session.turns.push({ id: `turn-${pad3(s.seq.turn)}`, ...draft });
      session.updatedAt = at;
      return ok(session);
    });
  });

  registerRunHandlers(api, env);
}
