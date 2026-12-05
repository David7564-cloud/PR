import { describe, expect, it } from 'vitest';
import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { API, type BoardData, type Card, type HistoryEntry, type LcState } from '../domain';
import { initialState } from '../generator';
import { STATE_KEY, worldFor } from '../handlers';
import { setup } from './api-helpers';
import { NOW, VALID_INPUT } from './helpers';

describe('보드 조회', () => {
  it('첫 조회에서 합성 세계로 상태를 만들고 저장한다', async () => {
    const { call, store } = setup();
    const board = await call<BoardData>(`GET ${API}/board`);
    const expected = initialState(worldFor(42, 'normal'), NOW.toISOString());
    expect(board.today).toBe('2026-06-30');
    expect(board.cards.map((c) => c.id).sort()).toEqual(expected.cards.map((c) => c.id).sort());
    expect(board.managers).toEqual(expected.managers);
    expect((await store.get<LcState>(STATE_KEY))?.seed).toBe(42);
  });
  // 저장소는 키트(DemoProvider)가 시드·시나리오를 바꿀 때마다 먼저 비운다. 그래서 seed·scenario 가 다른 상태·메타는
  // 이전 API 인스턴스의 늦은 요청뿐이다: 새 세계를 덮어쓰지 않고 INVALID_STATE 로 거부한다(Agent Office 와 같은 규칙).
  it('다른 시드로 저장된 상태가 있으면 거부하고 그 상태를 건드리지 않는다', async () => {
    const { call, store } = setup();
    const other = initialState(worldFor(7, 'normal'), NOW.toISOString());
    await store.set(STATE_KEY, other);
    await expect(call(`GET ${API}/board`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${API}/sync`, {})).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get<LcState>(STATE_KEY)).toEqual(other);
  });
  it('키트 메타가 다른 시드·시나리오면(비운 뒤 새 세계로 바뀐 저장소) 상태를 새로 만들지 않고 거부한다', async () => {
    const { call, store } = setup();
    await store.set(DEMO_META_KEY, { seed: 9, scenario: 'normal' });
    await expect(call(`GET ${API}/board`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get(STATE_KEY)).toBeUndefined();
    await store.set(DEMO_META_KEY, { seed: 42, scenario: 'normal' });
    const board = await call<BoardData>(`GET ${API}/board`);
    const expected = initialState(worldFor(42, 'normal'), NOW.toISOString());
    expect(board.cards.map((c) => c.title).sort()).toEqual(expected.cards.map((c) => c.title).sort());
    expect((await store.get<LcState>(STATE_KEY))?.seed).toBe(42);
  });
  it('오류 시나리오: 첫 조회만 실패하고 다시 시도하면 성공', async () => {
    const { call } = setup('error');
    await expect(call(`GET ${API}/board`)).rejects.toMatchObject({ code: 'SIMULATED_FAILURE' });
    await expect(call<BoardData>(`GET ${API}/board`)).resolves.toMatchObject({ today: '2026-06-30' });
  });
  it('빈 시나리오는 카드가 없다', async () => {
    const { call } = setup('empty');
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toEqual([]);
  });
});

describe('카드 CRUD 와 이력', () => {
  it('생성·수정·단계 변경·삭제가 이력으로 남는다', async () => {
    const { call } = setup('empty');
    const created = await call<Card>(`POST ${API}/cards`, VALID_INPUT);
    expect(created).toMatchObject({ id: 'card-001', title: 'Sample Card 01', stage: 'contract', source: 'manual', updatedAt: NOW.toISOString() });
    const updated = await call<Card>(`PUT ${API}/cards/card-001`, { ...VALID_INPUT, title: 'Sample Card 02' });
    expect(updated.title).toBe('Sample Card 02');
    const moved = await call<Card>(`PATCH ${API}/cards/card-001/stage`, { stage: 'live' });
    expect(moved.stage).toBe('live');
    const history = await call<HistoryEntry[]>(`GET ${API}/cards/card-001/history`);
    expect(history.map((h) => h.action)).toEqual(['stage', 'update', 'create']);
    expect(history[0].changes).toEqual([{ field: 'stage', from: 'contract', to: 'live' }]);
    expect(history[1].changes).toEqual([{ field: 'title', from: 'Sample Card 01', to: 'Sample Card 02' }]);
    expect(history.every((h) => h.via === 'manual')).toBe(true);
    await call(`DELETE ${API}/cards/card-001`);
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toEqual([]);
  });
  it('검증 실패·없는 카드·같은 단계', async () => {
    const { call } = setup('empty');
    await expect(call(`POST ${API}/cards`, { ...VALID_INPUT, title: '', date: '2026-02-30' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'title:required,date:invalid-date',
    });
    await expect(call(`PUT ${API}/cards/card-999`, VALID_INPUT)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await call(`POST ${API}/cards`, VALID_INPUT);
    await expect(call(`PATCH ${API}/cards/card-001/stage`, { stage: 'nope' })).rejects.toMatchObject({ code: 'VALIDATION' });
    await call(`PATCH ${API}/cards/card-001/stage`, { stage: 'contract' });
    expect(await call<HistoryEntry[]>(`GET ${API}/cards/card-001/history`)).toHaveLength(1);
  });
});
