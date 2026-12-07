import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { locked } from '@shared/demo-kit/lock';
import type { LLMProvider } from '@shared/engine/llm';
import { MockApiError, type HandlerContext } from '@shared/mock-api/types';
import { launchWorld, type LaunchWorld } from '@synthetic/launch-world';
import type { Scenario } from '@synthetic/scenarios';
import { pad3, STATE_KEY, STATE_VERSION, type Card, type Change, type FieldErrors, type HistoryAction, type LcState } from './domain';
import { initialState } from './generator';

export { STATE_KEY };
export interface HandlerEnv { llm: LLMProvider; now: () => Date }

const worlds = new Map<string, LaunchWorld>();
/** (seed, scenario) 별 가상 세계. 최근 8개까지만 캐시한다. */
export function worldFor(seed: number, scenario: Scenario): LaunchWorld {
  const key = `${seed}:${scenario}`;
  let w = worlds.get(key);
  if (!w) {
    if (worlds.size >= 8) worlds.clear();
    w = launchWorld(seed, scenario);
    worlds.set(key, w);
  }
  return w;
}

const sameWorld = (x: { seed: number; scenario: Scenario }, ctx: HandlerContext) => x.seed === ctx.seed && x.scenario === ctx.scenario;

/**
 * 저장된 상태가 없거나 형식 번호(STATE_VERSION)가 다르면 가상 세계로 새로 만든다.
 * 키트(DemoProvider)는 시드·시나리오가 바뀌는 모든 경로에서 저장소를 먼저 비우고 메타를 쓴다.
 * 그래서 메타나 저장된 상태의 seed·scenario 가 요청과 다르면 이전 API 인스턴스의 늦은 요청이다: INVALID_STATE 로 거부한다.
 */
export async function loadState(ctx: HandlerContext): Promise<LcState> {
  const meta = await ctx.store.get<{ seed: number; scenario: Scenario }>(DEMO_META_KEY);
  if (meta && !sameWorld(meta, ctx)) throw new MockApiError('INVALID_STATE', '다른 시드·시나리오의 저장소입니다');
  const saved = await ctx.store.get<LcState>(STATE_KEY);
  if (saved) {
    if (!sameWorld(saved, ctx)) throw new MockApiError('INVALID_STATE', '다른 시드·시나리오의 저장 상태입니다');
    if (saved.version === STATE_VERSION) return saved;
  }
  const fresh = initialState(worldFor(ctx.seed, ctx.scenario));
  await ctx.store.set(STATE_KEY, fresh);
  return fresh;
}

export function readState<T>(ctx: HandlerContext, fn: (s: LcState) => T): Promise<T> {
  return locked(ctx.store, async () => fn(await loadState(ctx)));
}

/** fn 이 상태를 고친 뒤 저장한다. fn 이 던지면 저장하지 않는다(검증은 수정 전에 한다). */
export function mutateState<T>(ctx: HandlerContext, fn: (s: LcState) => T): Promise<T> {
  return locked(ctx.store, async () => {
    const s = await loadState(ctx);
    const result = fn(s);
    await ctx.store.set(STATE_KEY, s);
    return result;
  });
}

/** by: 화면에서 바꾼 값은 s.actor, 자동수집 병합은 ''. */
export function pushHistory(s: LcState, card: Card, action: HistoryAction, changes: Change[], by: string, at: string): void {
  s.seq.history += 1;
  s.history.push({ id: `hist-${pad3(s.seq.history)}`, cardId: card.id, cardTitle: card.title, at, action, changes, by });
}

export function findCard(s: LcState, id: string): Card {
  const card = s.cards.find((c) => c.id === id);
  if (!card) throw new MockApiError('NOT_FOUND', `카드 없음: ${id}`);
  return card;
}

export function validationError(errors: FieldErrors): MockApiError {
  return new MockApiError('VALIDATION', Object.entries(errors).map(([k, v]) => `${k}:${v}`).join(','));
}
