import { describe, expect, it } from 'vitest';
import { API, MAX_FIELDS, validateFieldInput, type BoardData, type FieldDef, type HistoryEntry, type Snapshot } from '../domain';
import { setup } from './api-helpers';

const PLATFORM: FieldDef = { id: 'fld-001', name: 'Platform', type: 'select', options: ['Mobile', 'PC', 'Tablet'], hidden: false };

describe('validateFieldInput', () => {
  it('이름 필수·길이·중복(대소문자 무시), 형식, 선택지', () => {
    expect(validateFieldInput({ name: ' Budget ', type: 'number' }, [PLATFORM], null)).toEqual({
      ok: true, value: { name: 'Budget', type: 'number', options: [], hidden: false },
    });
    expect(validateFieldInput({ name: '', type: 'text' }, [], null)).toEqual({ ok: false, errors: { name: 'required' } });
    expect(validateFieldInput({ name: 'x'.repeat(31), type: 'text' }, [], null)).toEqual({ ok: false, errors: { name: 'too-long' } });
    expect(validateFieldInput({ name: 'platform', type: 'text' }, [PLATFORM], null)).toEqual({ ok: false, errors: { name: 'duplicate' } });
    expect(validateFieldInput({ name: 'platform', type: 'text' }, [PLATFORM], 'fld-001').ok).toBe(true);
    expect(validateFieldInput({ name: 'A', type: 'color' }, [], null)).toEqual({ ok: false, errors: { type: 'invalid-value' } });
    expect(validateFieldInput({ name: 'A', type: 'select', options: [' ', ''] }, [], null)).toEqual({ ok: false, errors: { options: 'required' } });
    expect(validateFieldInput({ name: 'A', type: 'select', options: Array.from({ length: 13 }, (_, i) => `o${i}`) }, [], null)).toEqual({
      ok: false, errors: { options: 'too-many' },
    });
    expect(validateFieldInput({ name: 'A', type: 'select', options: ['B', ' B ', 'C'] }, [], null)).toEqual({
      ok: true, value: { name: 'A', type: 'select', options: ['B', 'C'], hidden: false },
    });
    expect(validateFieldInput({ name: 'A', type: 'text', options: ['x'], hidden: true }, [], null)).toEqual({
      ok: true, value: { name: 'A', type: 'text', options: [], hidden: true },
    });
  });
});

describe('validateFieldInput 경계', () => {
  it('선택지 12개·이름 30자·선택지 30자까지는 받고, 선택지 31자·숨김이 참거짓이 아님·이름이 글자가 아님은 거부한다', () => {
    expect(validateFieldInput({ name: 'A', type: 'select', options: Array.from({ length: 12 }, (_, i) => `o${i}`) }, [], null).ok).toBe(true);
    expect(validateFieldInput({ name: 'x'.repeat(30), type: 'text' }, [], null).ok).toBe(true);
    expect(validateFieldInput({ name: 'A', type: 'select', options: ['o'.repeat(30)] }, [], null).ok).toBe(true);
    expect(validateFieldInput({ name: 'A', type: 'select', options: ['o'.repeat(31)] }, [], null)).toEqual({ ok: false, errors: { options: 'too-long' } });
    expect(validateFieldInput({ name: 'A', type: 'text', hidden: 'yes' }, [], null)).toEqual({ ok: false, errors: { hidden: 'invalid-value' } });
    expect(validateFieldInput({ name: 123, type: 'text' }, [], null)).toEqual({ ok: false, errors: { name: 'invalid-value' } });
  });
});

describe('필드 API', () => {
  it('추가하면 fld-002 가 생기고 보드에 보이며 이력은 그대로다', async () => {
    const { call } = setup();
    const history = await call<HistoryEntry[]>(`GET ${API}/history`);
    const field = await call<FieldDef>(`POST ${API}/fields`, { name: 'Budget', type: 'number' });
    expect(field).toEqual({ id: 'fld-002', name: 'Budget', type: 'number', options: [], hidden: false });
    expect((await call<BoardData>(`GET ${API}/board`)).fields.map((f) => f.id)).toEqual(['fld-001', 'fld-002']);
    expect(await call<HistoryEntry[]>(`GET ${API}/history`)).toEqual(history);
  });
  it(`${MAX_FIELDS}개를 넘으면 LIMIT, 잘못된 값은 VALIDATION`, async () => {
    const { call } = setup();
    await expect(call(`POST ${API}/fields`, { name: 'Platform', type: 'text' })).rejects.toMatchObject({ code: 'VALIDATION' });
    for (let i = 2; i <= MAX_FIELDS; i++) await call(`POST ${API}/fields`, { name: `Extra ${i}`, type: 'text' });
    await expect(call(`POST ${API}/fields`, { name: 'One more', type: 'text' })).rejects.toMatchObject({ code: 'LIMIT' });
  });
  it('선택지를 줄이면 맞지 않는 값만 지우고 지운 카드 수를 돌려준다', async () => {
    const { call } = setup();
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    const tablet = cards.filter((c) => c.custom['fld-001'] === 'Tablet').length;
    expect(tablet).toBeGreaterThan(0);
    const res = await call<{ field: FieldDef; cleared: number }>(`PATCH ${API}/fields/fld-001`, { options: ['Mobile', 'PC'] });
    expect(res.field).toEqual({ ...PLATFORM, options: ['Mobile', 'PC'] });
    expect(res.cleared).toBe(tablet);
    const after = (await call<BoardData>(`GET ${API}/board`)).cards;
    expect(after.some((c) => c.custom['fld-001'] === 'Tablet')).toBe(false);
    expect(after.filter((c) => c.custom['fld-001'] === 'Mobile').length).toBe(cards.filter((c) => c.custom['fld-001'] === 'Mobile').length);
  });
  it('형식을 글자로 바꾸면 값은 남고, 숨김만 바꿀 수도 있다', async () => {
    const { call } = setup();
    const valuesOf = (cards: BoardData['cards']) => cards.map((c) => [c.id, c.custom['fld-001']]).filter(([, v]) => v !== undefined);
    const before = valuesOf((await call<BoardData>(`GET ${API}/board`)).cards);
    expect(before.length).toBeGreaterThan(0);
    expect((await call<{ cleared: number }>(`PATCH ${API}/fields/fld-001`, { type: 'text' })).cleared).toBe(0);
    expect(valuesOf((await call<BoardData>(`GET ${API}/board`)).cards)).toEqual(before);
    expect((await call<{ field: FieldDef }>(`PATCH ${API}/fields/fld-001`, { hidden: true })).field).toMatchObject({ type: 'text', hidden: true });
  });
  it('지우면 카드의 그 값도 지운다, 없는 필드는 NOT_FOUND', async () => {
    const { call } = setup();
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    const had = cards.filter((c) => c.custom['fld-001'] !== undefined).length;
    expect(await call(`DELETE ${API}/fields/fld-001`)).toEqual({ id: 'fld-001', cleared: had });
    const board = await call<BoardData>(`GET ${API}/board`);
    expect(board.fields).toEqual([]);
    expect(board.cards.every((c) => c.custom['fld-001'] === undefined)).toBe(true);
    await expect(call(`DELETE ${API}/fields/fld-001`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('새 필드 값을 카드 패치로 넣을 수 있다', async () => {
    const { call } = setup();
    await call(`POST ${API}/fields`, { name: 'Budget', type: 'number' });
    const snap = await call<Snapshot>(`PATCH ${API}/cards/card-001`, { custom: { 'fld-002': '1200' } });
    expect(snap.after?.custom['fld-002']).toBe('1200');
    await expect(call(`PATCH ${API}/cards/card-001`, { custom: { 'fld-002': 'many' } })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
  it('필드를 지우거나 형식을 바꾼 뒤에도 실행 취소·다시 실행은 실패하지 않고 맞지 않는 값만 빠진다', async () => {
    const { call } = setup();
    await call(`POST ${API}/fields`, { name: 'Budget', type: 'number' });
    const s1 = await call<Snapshot>(`PATCH ${API}/cards/card-001`, { note: 'budget set', custom: { 'fld-001': 'PC', 'fld-002': '1200' } });
    expect(s1.before?.note).not.toBe('budget set');
    expect((await call<{ cleared: number }>(`PATCH ${API}/fields/fld-002`, { type: 'date' })).cleared).toBe(1);
    await call(`DELETE ${API}/fields/fld-001`);
    const card001 = async () => (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.id === 'card-001');
    expect((await card001())?.custom).toEqual({});

    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: s1.before, from: s1.after }] })).resolves.toEqual({ count: 1 });
    expect(await card001()).toMatchObject({ note: s1.before?.note, custom: {} });

    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: s1.after, from: s1.before }] })).resolves.toEqual({ count: 1 });
    expect(await card001()).toMatchObject({ note: 'budget set', custom: {} });
  });
});
