import { describe, expect, it } from 'vitest';
import { API, type BoardData, type Card, type HistoryEntry, type Snapshot } from '../domain';
import { emptyStack, record, redoStep, UNDO_LIMIT, undoStep } from '../undo';
import { setup } from './api-helpers';
import { makeCard } from './helpers';

const a = makeCard({ id: 'card-001' });
const b = makeCard({ id: 'card-001', collab: 'active' });
const snap = (before: Card | null, after: Card | null, id = 'card-001'): Snapshot => ({ id, before, after });
/** 서버가 정하는 수정 시각은 비교에서 뺀다. */
const strip = (c: Card | undefined) => (c ? { ...c, updatedAt: '' } : c);

describe('undo 스택', () => {
  it('기록하면 과거에 쌓이고 다시 실행 목록은 비워진다', () => {
    let st = record(emptyStack(), { label: 'x', items: [snap(a, b)] });
    const undone = undoStep(st);
    expect(undone).not.toBeNull();
    st = record(undone!.stack, { label: 'y', items: [snap(a, b)] });
    expect(st.past.map((e) => e.label)).toEqual(['y']);
    expect(st.future).toEqual([]);
  });
  it('바뀐 것이 없는 스냅숏은 빼고, 모두 빠지면 기록하지 않는다', () => {
    const st = emptyStack();
    expect(record(st, { label: 'x', items: [snap(a, { ...a })] })).toBe(st);
    expect(record(st, { label: 'x', items: [snap(a, { ...a }), snap(a, b)] }).past[0].items).toHaveLength(1);
  });
  it(`최근 ${UNDO_LIMIT}개까지만 남긴다`, () => {
    let st = emptyStack();
    for (let i = 0; i < UNDO_LIMIT + 5; i++) st = record(st, { label: `e${i}`, items: [snap(a, b)] });
    expect(st.past).toHaveLength(UNDO_LIMIT);
    expect(st.past[0].label).toBe('e5');
  });
  it('실행 취소는 앞 모습을 거꾸로, 다시 실행은 뒤 모습을 순서대로 돌려준다', () => {
    const c1 = makeCard({ id: 'card-001' });
    const c2 = makeCard({ id: 'card-002' });
    const st = record(emptyStack(), { label: 'bulk', items: [snap(c1, null, 'card-001'), snap(c2, null, 'card-002')] });
    const u = undoStep(st)!;
    expect(u.entry.label).toBe('bulk');
    expect(u.restores).toEqual([{ id: 'card-002', card: c2, from: null }, { id: 'card-001', card: c1, from: null }]);
    expect(u.stack.past).toEqual([]);
    const r = redoStep(u.stack)!;
    expect(r.restores).toEqual([{ id: 'card-001', card: null, from: c1 }, { id: 'card-002', card: null, from: c2 }]);
    expect(r.stack.past).toHaveLength(1);
    expect(r.stack.future).toEqual([]);
    expect(undoStep(emptyStack())).toBeNull();
    expect(redoStep(emptyStack())).toBeNull();
  });
  it('A·B 기록 → 실행 취소 두 번은 B 다음 A, 다시 실행은 A 부터', () => {
    const A = makeCard({ id: 'card-001' });
    const A2 = makeCard({ id: 'card-001', owner: 'Demo Manager B' });
    const B = makeCard({ id: 'card-002' });
    const B2 = makeCard({ id: 'card-002', collab: 'active' });
    let st = record(emptyStack(), { label: 'A', items: [snap(A, A2, 'card-001')] });
    st = record(st, { label: 'B', items: [snap(B, B2, 'card-002')] });
    const u1 = undoStep(st)!;
    expect(u1.entry.label).toBe('B');
    expect(u1.restores).toEqual([{ id: 'card-002', card: B, from: B2 }]);
    expect(u1.stack.past.map((e) => e.label)).toEqual(['A']);
    expect(u1.stack.future.map((e) => e.label)).toEqual(['B']);
    const u2 = undoStep(u1.stack)!;
    expect(u2.entry.label).toBe('A');
    expect(u2.restores).toEqual([{ id: 'card-001', card: A, from: A2 }]);
    expect(u2.stack.past).toEqual([]);
    expect(u2.stack.future.map((e) => e.label)).toEqual(['B', 'A']);
    expect(undoStep(u2.stack)).toBeNull();
    const r1 = redoStep(u2.stack)!;
    expect(r1.entry.label).toBe('A');
    expect(r1.restores).toEqual([{ id: 'card-001', card: A2, from: A }]);
    expect(r1.stack.past.map((e) => e.label)).toEqual(['A']);
    expect(r1.stack.future.map((e) => e.label)).toEqual(['B']);
    const r2 = redoStep(r1.stack)!;
    expect(r2.entry.label).toBe('B');
    expect(r2.stack.past.map((e) => e.label)).toEqual(['A', 'B']);
    expect(r2.stack.future).toEqual([]);
    expect(redoStep(r2.stack)).toBeNull();
  });
  it('record·undoStep·redoStep 은 입력 스택과 항목을 바꾸지 않는다(깊게 얼린 입력)', () => {
    const deepFreeze = <T>(o: T): T => {
      if (o && typeof o === 'object' && !Object.isFrozen(o)) {
        Object.freeze(o);
        for (const v of Object.values(o)) deepFreeze(v);
      }
      return o;
    };
    const A = makeCard({ id: 'card-001' });
    const A2 = makeCard({ id: 'card-001', owner: 'Demo Manager B' });
    const B = makeCard({ id: 'card-002' });
    const B2 = makeCard({ id: 'card-002', collab: 'active' });
    const base = record(record(emptyStack(), { label: 'A', items: [snap(A, A2, 'card-001')] }), { label: 'B', items: [snap(B, B2, 'card-002')] });
    const st = deepFreeze(structuredClone(base));
    const entry = deepFreeze({ label: 'C', items: [snap(A2, A, 'card-001'), snap(B2, B, 'card-002')] });
    expect(() => record(st, entry)).not.toThrow();
    const u = undoStep(st)!;
    const mixed = deepFreeze({ past: [...u.stack.past], future: [...u.stack.future] });
    expect(() => redoStep(mixed)).not.toThrow();
    expect(() => undoStep(mixed)).not.toThrow();
    expect(st).toEqual(base);
    expect(entry.items.map((s) => s.id)).toEqual(['card-001', 'card-002']);
    expect(record(st, entry).past.map((e) => e.label)).toEqual(['A', 'B', 'C']);
  });
  it('한 작업 안에 같은 카드 id 가 여러 번이면 마지막 스냅숏만 남긴다(서버가 중복 id 를 거부하므로)', () => {
    const A = makeCard({ id: 'card-001' });
    const A2 = makeCard({ id: 'card-001', owner: 'Demo Manager B' });
    const A3 = makeCard({ id: 'card-001', owner: 'Demo Manager C' });
    const B = makeCard({ id: 'card-002' });
    const B2 = makeCard({ id: 'card-002', collab: 'active' });
    const st = record(emptyStack(), { label: 'x', items: [snap(A, A2, 'card-001'), snap(B, B2, 'card-002'), snap(A2, A3, 'card-001')] });
    expect(st.past[0].items).toEqual([snap(B, B2, 'card-002'), snap(A2, A3, 'card-001')]);
    expect(undoStep(st)!.restores.map((r) => r.id)).toEqual(['card-001', 'card-002']);
  });
});

describe('실행 취소 왕복(API)', () => {
  it('패치 → 실행 취소 → 다시 실행', async () => {
    const { call } = setup();
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    const target = cards.find((c) => c.collab !== 'done')!;
    const s1 = await call<Snapshot>(`PATCH ${API}/cards/${target.id}`, { collab: 'done', owner: '' });
    let st = record(emptyStack(), { label: 'patch', items: [s1] });
    const u = undoStep(st)!;
    await call(`POST ${API}/cards/apply`, { items: u.restores });
    st = u.stack;
    let now = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.id === target.id);
    expect(strip(now)).toEqual(strip(target));
    const history = await call<HistoryEntry[]>(`GET ${API}/history?cardId=${target.id}`);
    expect(history[0]).toMatchObject({ action: 'restore', by: 'Demo Manager A' });
    const r = redoStep(st)!;
    await call(`POST ${API}/cards/apply`, { items: r.restores });
    now = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.id === target.id);
    expect(strip(now)).toEqual(strip(s1.after!));
    // 실행 취소 사이에 다른 필드를 바꿔도 그 값은 남는다(스냅숏에서 바뀐 필드만 되돌린다).
    await call(`PATCH ${API}/cards/${target.id}`, { note: 'later edit' });
    await call(`POST ${API}/cards/apply`, { items: undoStep(r.stack)!.restores });
    now = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.id === target.id);
    expect(now).toMatchObject({ collab: target.collab, owner: target.owner, note: 'later edit' });
  });
  it('일괄 삭제 → 실행 취소하면 같은 id 로 돌아오고, 새 카드 번호는 겹치지 않는다', async () => {
    const { call } = setup();
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    const ids = cards.slice(0, 2).map((c) => c.id);
    const res = await call<{ items: Snapshot[] }>(`POST ${API}/cards/bulk`, { ids, remove: true });
    const u = undoStep(record(emptyStack(), { label: 'delete', items: res.items }))!;
    await call(`POST ${API}/cards/apply`, { items: u.restores });
    const after = (await call<BoardData>(`GET ${API}/board`)).cards;
    expect(after).toHaveLength(cards.length);
    for (const id of ids) expect(strip(after.find((c) => c.id === id))).toEqual(strip(cards.find((c) => c.id === id)));
    const created = await call<Snapshot>(`POST ${API}/cards`, { title: 'Project Bloom 77' });
    expect(after.some((c) => c.id === created.id)).toBe(false);
  });
});
