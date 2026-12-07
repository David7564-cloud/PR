import { locked } from '@shared/demo-kit/lock';
import { createMockLLM, type LLMProvider, type MockLLMOptions } from '@shared/engine/llm';
import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok } from '@shared/mock-api/types';
import {
  API, applyPatch, blankCard, byDateThenId, CARD_SOURCES, checkCustom, checkDateOrder, customValueOk, diffCard, EDITABLE, isIsoDate, MAX_BULK, MAX_FIELDS, pad3,
  validateCardPatch, validateFieldInput, validateNewCard, type BoardData, type Card, type CardSource, type FieldDef, type LcState, type Snapshot,
} from './domain';
import { EXTRACT_TASK, extractSchedule } from './extract';
import { registerInboxHandlers } from './inbox-handlers';
import { takenKeys, type UniqueKey } from './merge';
import { parseScoreResult, SCORE_TASK, scoreFromInput } from './score';
import { findCard, loadState, mutateState, pushHistory, readState, STATE_KEY, validationError, type HandlerEnv } from './state';

export { STATE_KEY, worldFor } from './state';

/** 일정 추출 규칙을 등록한 MockLLM. 실제 LLM 호출 없음. */
export function createLaunchCalendarLLM(seed: number, opts: Omit<MockLLMOptions, 'seed'> = {}): LLMProvider {
  const llm = createMockLLM({ seed, ...opts });
  llm.register(EXTRACT_TASK, (req) => {
    const result = extractSchedule(req.input);
    return { output: JSON.stringify(result), data: result };
  });
  llm.register(SCORE_TASK, (req) => {
    const result = scoreFromInput(req.input, seed);
    return { output: JSON.stringify(result), data: result };
  });
  return llm;
}

export interface LaunchCalendarDeps { llm: LLMProvider; now?: () => Date }

export const boardView = (s: LcState): BoardData => ({
  cards: [...s.cards].sort(byDateThenId),
  today: s.today,
  managers: s.managers,
  partners: s.partners,
  fields: s.fields,
  actor: s.actor,
});

/** 되살린 카드에서 비운 상품 ID·링크(그 사이 다른 카드가 쓰게 된 키). */
export interface ClearedKeys { id: string; fields: UniqueKey[] }
/** POST /cards/apply 응답. clearedKeys 는 비운 키가 있을 때만 있다. */
export interface ApplyResult { count: number; clearedKeys?: ClearedKeys[] }

const ID_RE = /^card-\d{3,}$/;
/** 일괄 패치로 바꿀 수 있는 필드. */
const BULK_FIELDS = ['owner'] as const;

function idList(raw: unknown): string[] {
  const ids = (raw as { ids?: unknown } | null | undefined)?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BULK || !ids.every((x) => typeof x === 'string')) {
    throw validationError({ ids: 'invalid-value' });
  }
  return [...new Set(ids as string[])];
}

/**
 * 생성·패치용 고유 키 검사: next 의 상품 ID·링크 중 다른 카드가 이미 쓰는 값은 duplicate.
 * prev(패치 전 카드)가 있으면 바뀌는 키만 본다(이미 겹친 예전 카드가 자기 값을 그대로 두는 편집은 막지 않는다). 빈 값은 겹쳐도 된다.
 */
function keyErrors(next: Card, cards: readonly Card[], prev: Card | null = null): Partial<Record<UniqueKey, 'duplicate'>> {
  const others = cards.filter((x) => x.id !== next.id);
  const taken = takenKeys(next, others).filter((f) => prev === null || prev[f] !== next[f]);
  return Object.fromEntries(taken.map((f) => [f, 'duplicate'] as const));
}

const asObject = (x: unknown): Record<string, unknown> | null =>
  typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * 되돌리기 한 건을 검증해 "이 id 를 이 카드로(null = 지움)" 로 바꾼다. 상태는 바꾸지 않는다.
 * from(스냅숏의 반대편)과 card 가 모두 카드이고 지금 카드가 있으면 둘이 다른 필드만 지금 카드에 되돌린다(필드 단위).
 * from 이 없으면(옛 호출) 카드를 통째로 덮는다. from 이 null 이거나 card 가 null 이거나 지금 카드가 없으면 통째로 만들기·지우기·되살리기.
 */
function restorePlan(s: LcState, raw: unknown, at: string): { id: string; next: Card | null } {
  const o = (asObject(raw) ?? {}) as { id?: unknown; card?: unknown; from?: unknown };
  if (typeof o.id !== 'string' || !ID_RE.test(o.id)) throw validationError({ id: 'invalid-value' });
  if (o.card === null) return { id: o.id, next: null };
  const c = asObject(o.card);
  if (c === null || c.id !== o.id) throw validationError({ card: 'invalid-value' });
  const from = o.from === undefined || o.from === null ? null : asObject(o.from);
  if (o.from !== undefined && o.from !== null && (from === null || from.id !== o.id)) throw validationError({ from: 'invalid-value' });
  const patch: Record<string, unknown> = {};
  for (const k of EDITABLE) patch[k] = c[k];
  // 그 사이 지운 사용자 정의 필드의 값과 지금 필드 정의에 맞지 않는 값(빠진 선택지·바뀐 형식)은 버린다.
  const custom = asObject(c.custom) ?? {};
  patch.custom = Object.fromEntries(Object.entries(custom).filter(([id, value]) => checkCustom({ [id]: value }, s.fields).ok));
  // 되돌림은 예전 모습을 그대로 되살린다: 상품 ID·링크 형식과 날짜 순서는 보지 않는다(restore 모드).
  const v = validateCardPatch(patch, s.fields, 'restore');
  if (!v.ok) throw validationError(v.errors);
  const cur = s.cards.find((x) => x.id === o.id);
  const source = (CARD_SOURCES as readonly string[]).includes(String(c.source)) ? (c.source as CardSource) : null;
  const statusSince = typeof c.statusSince === 'string' && isIsoDate(c.statusSince) ? c.statusSince : null;
  if (from && cur) {
    const next: Card = { ...cur, custom: { ...cur.custom } };
    let touched = false;
    const value = v.value as Record<string, unknown>;
    for (const k of EDITABLE) {
      if (sameValue(from[k], c[k])) continue;
      (next as unknown as Record<string, unknown>)[k] = value[k];
      touched = true;
    }
    const fromCustom = asObject(from.custom) ?? {};
    const wanted = v.value.custom ?? {};
    for (const id of new Set([...Object.keys(fromCustom), ...Object.keys(custom)])) {
      if (sameValue(fromCustom[id], custom[id])) continue;
      if (wanted[id]) next.custom[id] = wanted[id];
      else delete next.custom[id];
      touched = true;
    }
    if (source && !sameValue(from.source, c.source)) {
      next.source = source;
      touched = true;
    }
    if (statusSince && !sameValue(from.statusSince, c.statusSince)) {
      next.statusSince = statusSince;
      touched = true;
    }
    if (touched) next.updatedAt = at;
    return { id: o.id, next };
  }
  const base = cur ?? blankCard(o.id, s.today, at);
  const next = applyPatch({ ...base, custom: {} }, v.value, s.today, at);
  next.source = source ?? base.source;
  next.statusSince = statusSince ?? base.statusSince;
  return { id: o.id, next };
}

function findField(s: LcState, id: string): FieldDef {
  const field = s.fields.find((f) => f.id === id);
  if (!field) throw new MockApiError('NOT_FOUND', `필드 없음: ${id}`);
  return field;
}

/** drop 이 참인 값을 카드에서 지우고 지운 카드 수를 돌려준다. 필드 스키마 편집이라 이력·수정 시각은 바꾸지 않는다. */
function clearValues(s: LcState, fieldId: string, drop: (value: string) => boolean): number {
  let n = 0;
  s.cards = s.cards.map((c) => {
    const v = c.custom[fieldId];
    if (v === undefined || !drop(v)) return c;
    n += 1;
    const custom = { ...c.custom };
    delete custom[fieldId];
    return { ...c, custom };
  });
  return n;
}

/** `/api/launch-calendar/...` 핸들러 등록. 모두 순수 함수 + 저장소(ctx.store) 만 쓴다. */
export function registerLaunchCalendar(api: MockApi, deps: LaunchCalendarDeps): void {
  const env: HandlerEnv = { llm: deps.llm, now: deps.now ?? (() => new Date()) };
  const stamp = () => env.now().toISOString();

  api.register(`GET ${API}/board`, (_req, ctx) =>
    locked(ctx.store, async () => {
      const s = await loadState(ctx);
      if (ctx.scenario === 'error' && !s.firstLoadFailed) {
        s.firstLoadFailed = true;
        await ctx.store.set(STATE_KEY, s);
        throw new MockApiError('SIMULATED_FAILURE', '오류 시나리오: 첫 조회를 일부러 실패시킵니다');
      }
      return ok(boardView(s));
    }),
  );

  api.register(`POST ${API}/cards`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const v = validateNewCard(req.body, s.fields);
      if (!v.ok) throw validationError(v.errors);
      const at = stamp();
      s.seq.card += 1;
      const card = applyPatch(blankCard(`card-${pad3(s.seq.card)}`, s.today, at), v.value, s.today, at);
      // 상품 ID·링크는 카드마다 고유(병합·수신함·되돌림과 같은 규칙). 다른 카드가 쓰는 값이면 거부한다.
      const errors = { ...checkDateOrder(card), ...keyErrors(card, s.cards) };
      if (Object.keys(errors).length > 0) throw validationError(errors);
      s.cards.push(card);
      pushHistory(s, card, 'create', diffCard(null, card), s.actor, at);
      return ok<Snapshot>({ id: card.id, before: null, after: card });
    }),
  );

  api.register(`PATCH ${API}/cards/:id`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const card = findCard(s, req.params.id);
      const v = validateCardPatch(req.body, s.fields);
      if (!v.ok) throw validationError(v.errors);
      const at = stamp();
      const next = applyPatch(card, v.value, s.today, at);
      // 날짜 순서는 날짜·선공개 시작일을 보낸 패치만 본다(이미 어긋난 예전 카드의 다른 필드 편집은 막지 않는다).
      const order = v.value.date !== undefined || v.value.earlyDate !== undefined ? checkDateOrder(next) : {};
      // 상품 ID·링크는 바꾸는 값만 다른 카드와 겹치는지 본다(자기 값을 다시 보내는 패치는 받는다).
      const errors = { ...order, ...keyErrors(next, s.cards, card) };
      if (Object.keys(errors).length > 0) throw validationError(errors);
      const changes = diffCard(card, next);
      if (changes.length === 0) return ok<Snapshot>({ id: card.id, before: card, after: card });
      s.cards = s.cards.map((c) => (c.id === card.id ? next : c));
      pushHistory(s, next, 'update', changes, s.actor, at);
      return ok<Snapshot>({ id: card.id, before: card, after: next });
    }),
  );

  // 일괄: { ids, patch } 또는 { ids, remove: true }. patch 는 담당(owner)만 받는다(화면은 담당 일괄 변경만 보낸다).
  // 없는 카드가 하나라도 있으면 아무것도 바꾸지 않는다.
  api.register(`POST ${API}/cards/bulk`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const ids = idList(req.body);
      const body = req.body as { patch?: unknown; remove?: unknown };
      const targets = ids.map((id) => findCard(s, id));
      const at = stamp();
      if (body.remove === true) {
        s.cards = s.cards.filter((c) => !ids.includes(c.id));
        for (const c of targets) pushHistory(s, c, 'delete', diffCard(c, null), s.actor, at);
        return ok({ items: targets.map((c): Snapshot => ({ id: c.id, before: c, after: null })) });
      }
      if (Object.keys(asObject(body.patch) ?? {}).some((k) => !(BULK_FIELDS as readonly string[]).includes(k))) {
        throw validationError({ patch: 'invalid-value' });
      }
      const v = validateCardPatch(body.patch ?? null, s.fields);
      if (!v.ok) throw validationError(v.errors);
      if (Object.keys(v.value).length === 0) throw validationError({ patch: 'required' });
      const items: Snapshot[] = [];
      for (const c of targets) {
        const next = applyPatch(c, v.value, s.today, at);
        const changes = diffCard(c, next);
        if (changes.length === 0) continue;
        s.cards = s.cards.map((x) => (x.id === c.id ? next : x));
        pushHistory(s, next, 'update', changes, s.actor, at);
        items.push({ id: c.id, before: c, after: next });
      }
      return ok({ items });
    }),
  );

  // 실행 취소·다시 실행: { items: [{ id, card, from? }] } → { count, clearedKeys? }. 필드 단위 규칙은 restorePlan. 모두 검증한 뒤 반영한다.
  api.register(`POST ${API}/cards/apply`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const items = (req.body as { items?: unknown } | null | undefined)?.items;
      if (!Array.isArray(items) || items.length === 0 || items.length > MAX_BULK) throw validationError({ items: 'invalid-value' });
      const at = stamp();
      const plan = items.map((raw) => restorePlan(s, raw, at));
      // 한 요청에 같은 카드가 두 번 오면 앞 항목의 결과를 뒤 항목이 말없이 덮으므로 거부한다.
      if (new Set(plan.map((p) => p.id)).size !== plan.length) throw validationError({ items: 'duplicate' });
      const planIds = new Set(plan.map((p) => p.id));
      const clearedKeys: ClearedKeys[] = [];
      let count = 0;
      for (const p of plan) {
        const cur = s.cards.find((x) => x.id === p.id) ?? null;
        let next = p.next;
        // 지운 카드를 되살릴 때(실행 취소한 삭제, 다시 실행한 생성) 그 사이 다른 카드가 쓰게 된 상품 ID·링크는 비운다(카드마다 달라야 하는 키).
        // 같은 요청으로 함께 되살리거나 바꾸는 카드는 비교에서 뺀다(일괄 삭제를 한 번에 되살리면 원래 모습 그대로).
        // 필드 단위로 되돌리는 카드도 같다: 되찾는 키(지금 값과 다른 키)를 다른 카드가 쓰면 비운다. 지금 값을 그대로 두는 키는 보지 않는다.
        if (next !== null) {
          const want = next;
          const taken = takenKeys(want, s.cards.filter((x) => !planIds.has(x.id))).filter((f) => cur === null || cur[f] !== want[f]);
          if (taken.length > 0) {
            next = { ...want };
            for (const f of taken) next[f] = '';
            clearedKeys.push({ id: p.id, fields: taken });
          }
        }
        const changes = diffCard(cur, next);
        if (changes.length === 0) continue;
        if (next === null) s.cards = s.cards.filter((x) => x.id !== p.id);
        else if (cur) s.cards = s.cards.map((x) => (x.id === p.id ? (next as Card) : x));
        else s.cards.push(next);
        pushHistory(s, (next ?? cur) as Card, 'restore', changes, s.actor, at);
        count += 1;
      }
      // 되살린 카드 번호와 다음 새 카드 번호가 겹치지 않게 한다.
      s.seq.card = Math.max(s.seq.card, ...s.cards.map((c) => Number(c.id.slice('card-'.length)) || 0));
      // clearedKeys 는 비운 키가 있을 때만 넣는다(count 만 읽는 호출은 그대로 동작).
      return ok<ApplyResult>(clearedKeys.length > 0 ? { count, clearedKeys } : { count });
    }),
  );

  // AI 점수: 읽기 → MockLLM → 응답 검증. 상태를 바꾸지 않는다(등급 적용은 사람이 카드 패치로 한다).
  api.register(`POST ${API}/cards/:id/score`, async (req, ctx) => {
    const input = await readState(ctx, (s) => JSON.stringify({ card: findCard(s, req.params.id), today: s.today }));
    const res = await env.llm.complete({ task: SCORE_TASK, input });
    const result = parseScoreResult(res.data);
    if (!result || result.cardId !== req.params.id) throw new MockApiError('INVALID_OUTPUT', 'AI 시뮬레이션 점수 응답 형식이 맞지 않습니다');
    return ok(result);
  });

  api.register(`POST ${API}/fields`, (req, ctx) =>
    mutateState(ctx, (s) => {
      if (s.fields.length >= MAX_FIELDS) throw new MockApiError('LIMIT', `사용자 정의 필드는 ${MAX_FIELDS}개까지입니다`);
      const v = validateFieldInput(req.body, s.fields, null);
      if (!v.ok) throw validationError(v.errors);
      s.seq.field += 1;
      const field: FieldDef = { id: `fld-${pad3(s.seq.field)}`, ...v.value };
      s.fields.push(field);
      return ok(field);
    }),
  );

  // 보낸 값만 바꾼다. 새 정의에 맞지 않는 카드 값은 지운다.
  api.register(`PATCH ${API}/fields/:id`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const cur = findField(s, req.params.id);
      const body = asObject(req.body) ?? {};
      const v = validateFieldInput({ name: cur.name, type: cur.type, options: cur.options, hidden: cur.hidden, ...body }, s.fields, cur.id);
      if (!v.ok) throw validationError(v.errors);
      const field: FieldDef = { id: cur.id, ...v.value };
      s.fields = s.fields.map((f) => (f.id === cur.id ? field : f));
      return ok({ field, cleared: clearValues(s, field.id, (value) => !customValueOk(field, value)) });
    }),
  );

  api.register(`DELETE ${API}/fields/:id`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const cur = findField(s, req.params.id);
      s.fields = s.fields.filter((f) => f.id !== cur.id);
      return ok({ id: cur.id, cleared: clearValues(s, cur.id, () => true) });
    }),
  );

  api.register(`GET ${API}/history`, (req, ctx) =>
    readState(ctx, (s) => {
      const cardId = req.query.cardId;
      const list = cardId ? s.history.filter((h) => h.cardId === cardId) : s.history;
      const num = (id: string) => Number(id.slice('hist-'.length)) || 0;
      return ok([...list].sort((a, b) => b.at.localeCompare(a.at) || num(b.id) - num(a.id)));
    }),
  );

  registerInboxHandlers(api, env);
}
