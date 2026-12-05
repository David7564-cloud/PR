import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { locked } from '@shared/demo-kit/lock';
import type { LLMProvider } from '@shared/engine/llm';
import { MockApiError, type HandlerContext } from '@shared/mock-api/types';
import { applyScenario, type Scenario, type ScenarioWorld } from '@synthetic/scenarios';
import { generateWorld } from '@synthetic/world';
import type { FieldErrors, Lead, LeadStatus, PoState } from './domain';
import { initialState } from './generator';

export const STATE_KEY = 'state';
export interface HandlerEnv { llm: LLMProvider; now: () => Date }

const worlds = new Map<string, ScenarioWorld>();
/** (seed, scenario) 별 합성 세계. 최근 8개까지만 캐시한다. */
export function worldFor(seed: number, scenario: Scenario): ScenarioWorld {
  const key = `${seed}:${scenario}`;
  let w = worlds.get(key);
  if (!w) {
    if (worlds.size >= 8) worlds.clear();
    w = applyScenario(generateWorld({ seed }), scenario);
    worlds.set(key, w);
  }
  return w;
}

const sameWorld = (x: { seed: number; scenario: Scenario }, ctx: HandlerContext) => x.seed === ctx.seed && x.scenario === ctx.scenario;

/**
 * 저장된 상태가 없으면 합성 세계로 새로 만든다.
 * 키트(DemoProvider)는 시드·시나리오가 바뀌는 모든 경로(URL 변경·재생성·초기화)에서 저장소를 먼저 비우고 메타를 쓴다.
 * 그러므로 메타나 저장된 상태의 seed·scenario 가 요청과 다르면 그 요청은 이전 API 인스턴스의 늦은 요청이다:
 * 새 세계를 덮어쓰거나 비워진 저장소에 이전 세계를 심지 않도록 INVALID_STATE 로 거부한다(다른 데모와 같은 규칙).
 */
export async function loadState(ctx: HandlerContext): Promise<PoState> {
  const meta = await ctx.store.get<{ seed: number; scenario: Scenario }>(DEMO_META_KEY);
  if (meta && !sameWorld(meta, ctx)) throw new MockApiError('INVALID_STATE', '다른 시드·시나리오의 저장소입니다');
  const saved = await ctx.store.get<PoState>(STATE_KEY);
  if (saved) {
    if (!sameWorld(saved, ctx)) throw new MockApiError('INVALID_STATE', '다른 시드·시나리오의 저장 상태입니다');
    return saved;
  }
  const fresh = initialState(worldFor(ctx.seed, ctx.scenario));
  await ctx.store.set(STATE_KEY, fresh);
  return fresh;
}

/** 읽기 전용 조회. 키트 `locked` 로 같은 저장소의 다른 요청과 한 줄로 세운다(키트 규칙 4). */
export function readState<T>(ctx: HandlerContext, fn: (s: PoState) => T): Promise<T> {
  return locked(ctx.store, async () => fn(await loadState(ctx)));
}

/** fn 이 상태를 고친 뒤 저장한다. fn 이 던지면 저장하지 않는다(검증은 수정 전에 한다). */
export function mutateState<T>(ctx: HandlerContext, fn: (s: PoState) => T): Promise<T> {
  return locked(ctx.store, async () => {
    const s = await loadState(ctx);
    const result = fn(s);
    await ctx.store.set(STATE_KEY, s);
    return result;
  });
}

export function findLead(s: PoState, id: string): Lead {
  const lead = s.leads.find((l) => l.id === id);
  if (!lead) throw new MockApiError('NOT_FOUND', `후보 없음: ${id}`);
  return lead;
}

export function requireStatus(lead: Lead, allowed: readonly LeadStatus[]): void {
  if (!allowed.includes(lead.status)) throw new MockApiError('INVALID_STATE', `처리할 수 없는 상태: ${lead.status}`);
}

export function validationError(errors: FieldErrors<string>): MockApiError {
  return new MockApiError('VALIDATION', Object.entries(errors).map(([k, v]) => `${k}:${v}`).join(','));
}

/** JobRunner 로 부르는 작업(수집·발송 큐)의 실행 번호와 시도 번호. number 타입 1 이상 정수만 받는다. */
export function parseRunBody(body: unknown): { runIndex: number; attempt: number } {
  const o = (typeof body === 'object' && body !== null ? body : {}) as { runIndex?: unknown; attempt?: unknown };
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1;
  if (!valid(o.runIndex) || !valid(o.attempt)) throw new MockApiError('VALIDATION', 'runIndex:required,attempt:required');
  return { runIndex: o.runIndex, attempt: o.attempt };
}
