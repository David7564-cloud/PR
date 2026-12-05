import { locked } from '@shared/demo-kit/lock';
import { createMockLLM, type LLMProvider, type MockLLMOptions } from '@shared/engine/llm';
import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok } from '@shared/mock-api/types';
import { STAGES, type Stage } from '@synthetic/world';
import { API, byDateThenId, diffCards, pad3, toInput, validateCardInput, type BoardData, type Card, type LcState } from './domain';
import { EXTRACT_TASK, extractSchedule } from './extract';
import { findCard, loadState, mutateState, pushHistory, readState, STATE_KEY, validationError, type HandlerEnv } from './state';
import { registerInboxHandlers } from './inbox-handlers';

export { STATE_KEY, worldFor } from './state';

/** 일정 추출 규칙을 등록한 MockLLM. 실제 LLM 호출 없음. */
export function createLaunchCalendarLLM(seed: number, opts: Omit<MockLLMOptions, 'seed'> = {}): LLMProvider {
  const llm = createMockLLM({ seed, ...opts });
  llm.register(EXTRACT_TASK, (req) => {
    const result = extractSchedule(req.input);
    return { output: JSON.stringify(result), data: result };
  });
  return llm;
}

export interface LaunchCalendarDeps { llm: LLMProvider; now?: () => Date }

const boardView = (s: LcState): BoardData => ({ cards: [...s.cards].sort(byDateThenId), today: s.today, managers: s.managers, partners: s.partners });

/** `/api/launch-calendar/...` 핸들러 등록. 모두 순수 함수 + 저장소(ctx.store) 만 쓴다. */
export function registerLaunchCalendar(api: MockApi, deps: LaunchCalendarDeps): void {
  const env: HandlerEnv = { llm: deps.llm, now: deps.now ?? (() => new Date()) };
  const stamp = () => env.now().toISOString();

  api.register(`GET ${API}/board`, (_req, ctx) =>
    locked(ctx.store, async () => {
      const s = await loadState(ctx, env);
      if (ctx.scenario === 'error' && !s.firstLoadFailed) {
        s.firstLoadFailed = true;
        await ctx.store.set(STATE_KEY, s);
        throw new MockApiError('SIMULATED_FAILURE', '오류 시나리오: 첫 조회를 일부러 실패시킵니다');
      }
      return ok(boardView(s));
    }),
  );

  api.register(`POST ${API}/cards`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const v = validateCardInput(req.body);
      if (!v.ok) throw validationError(v.errors);
      const at = stamp();
      s.seq.card += 1;
      const card: Card = { id: `card-${pad3(s.seq.card)}`, ...v.value, source: 'manual', updatedAt: at };
      s.cards.push(card);
      pushHistory(s, card.id, 'create', diffCards(null, v.value), 'manual', at);
      return ok(card);
    }),
  );

  api.register(`PUT ${API}/cards/:id`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const card = findCard(s, req.params.id);
      const v = validateCardInput(req.body);
      if (!v.ok) throw validationError(v.errors);
      const changes = diffCards(toInput(card), v.value);
      if (changes.length === 0) return ok(card);
      const at = stamp();
      Object.assign(card, v.value, { updatedAt: at });
      pushHistory(s, card.id, changes.length === 1 && changes[0].field === 'stage' ? 'stage' : 'update', changes, 'manual', at);
      return ok(card);
    }),
  );

  api.register(`PATCH ${API}/cards/:id/stage`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const card = findCard(s, req.params.id);
      const stage = (req.body as { stage?: unknown } | null | undefined)?.stage;
      if (typeof stage !== 'string' || !(STAGES as readonly string[]).includes(stage)) throw validationError({ stage: 'invalid-stage' });
      if (card.stage === stage) return ok(card);
      const at = stamp();
      pushHistory(s, card.id, 'stage', [{ field: 'stage', from: card.stage, to: stage }], 'manual', at);
      card.stage = stage as Stage;
      card.updatedAt = at;
      return ok(card);
    }),
  );

  api.register(`DELETE ${API}/cards/:id`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const card = findCard(s, req.params.id);
      s.cards = s.cards.filter((c) => c.id !== card.id);
      pushHistory(s, card.id, 'delete', [], 'manual', stamp());
      return ok({ id: card.id });
    }),
  );

  api.register(`GET ${API}/cards/:id/history`, (req, ctx) =>
    readState(ctx, env, (s) =>
      ok(s.history.filter((h) => h.cardId === req.params.id).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))),
    ),
  );

  registerInboxHandlers(api, env);
}
