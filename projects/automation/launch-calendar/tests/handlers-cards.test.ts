import { describe, expect, it } from 'vitest';
import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { API, STATE_VERSION, type BoardData, type Card, type HistoryEntry, type LcState, type Snapshot } from '../domain';
import { initialState } from '../generator';
import { STATE_KEY, worldFor } from '../handlers';
import { setup } from './api-helpers';
import { NOW } from './helpers';

const AT = NOW.toISOString();

describe('보드 조회', () => {
  it('첫 조회에서 상태를 만들고 저장한다', async () => {
    const { call, store } = setup();
    const board = await call<BoardData>(`GET ${API}/board`);
    const expected = initialState(worldFor(42, 'normal'));
    expect(board.today).toBe('2026-06-30');
    expect(board.cards.map((c) => c.id).sort()).toEqual(expected.cards.map((c) => c.id).sort());
    expect(board.fields).toEqual(expected.fields);
    expect(board.actor).toBe('Demo Manager A');
    expect((await store.get<LcState>(STATE_KEY))?.version).toBe(STATE_VERSION);
  });
  it('카드는 날짜 순, 날짜 미정은 맨 뒤', async () => {
    const { call } = setup();
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    const dated = cards.filter((c) => c.date);
    expect(dated.map((c) => c.date)).toEqual([...dated.map((c) => c.date)].sort());
    expect(cards.slice(dated.length).every((c) => c.date === '')).toBe(true);
  });
  it('다른 시드로 저장된 상태가 있으면 거부하고 그 상태를 건드리지 않는다', async () => {
    const { call, store } = setup();
    const other = initialState(worldFor(7, 'normal'));
    await store.set(STATE_KEY, other);
    await expect(call(`GET ${API}/board`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get<LcState>(STATE_KEY)).toEqual(other);
  });
  it('키트 메타가 다른 시드면 상태를 만들지 않고 거부한다', async () => {
    const { call, store } = setup();
    await store.set(DEMO_META_KEY, { seed: 9, scenario: 'normal' });
    await expect(call(`GET ${API}/board`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get(STATE_KEY)).toBeUndefined();
  });
  it('저장 형식 번호가 다르면(옛 상태) 새로 만든다', async () => {
    const { call, store } = setup();
    await store.set(STATE_KEY, { seed: 42, scenario: 'normal', cards: [] });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toHaveLength(40);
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

describe('카드 생성·패치', () => {
  it('생성: 제목만으로 직접 등록 카드, 이력 create, 바꾼 사람은 데모 사용자', async () => {
    const { call } = setup('empty');
    const snap = await call<Snapshot>(`POST ${API}/cards`, { title: 'Project Sample 01' });
    expect(snap.before).toBeNull();
    expect(snap.after).toMatchObject({ id: 'card-001', title: 'Project Sample 01', source: 'manual', collab: 'undecided', statusSince: '2026-06-30', updatedAt: AT });
    const history = await call<HistoryEntry[]>(`GET ${API}/history?cardId=card-001`);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ action: 'create', by: 'Demo Manager A', cardTitle: 'Project Sample 01', at: AT });
    expect(history[0].changes).toContainEqual({ field: 'title', from: '', to: 'Project Sample 01' });
    expect(history[0].changes).toContainEqual({ field: 'collab', from: '', to: 'undecided' });
  });
  it('검증 실패는 VALIDATION, 메시지는 필드:코드', async () => {
    const { call } = setup('empty');
    await expect(call(`POST ${API}/cards`, { title: '', date: '2026-02-30' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'title:required,date:invalid-date',
    });
  });
  it('패치: 바뀐 필드만 이력, 같은 값이면 이력 없음, 협업 상태가 바뀌면 상태 시작일은 오늘', async () => {
    const { call } = setup();
    const board = await call<BoardData>(`GET ${API}/board`);
    const card = board.cards.find((c) => c.collab === 'review' && c.owner !== 'Demo Manager B')!;
    const snap = await call<Snapshot>(`PATCH ${API}/cards/${card.id}`, { collab: 'active', owner: 'Demo Manager B' });
    expect(snap.before).toEqual(card);
    expect(snap.after).toMatchObject({ collab: 'active', owner: 'Demo Manager B', statusSince: '2026-06-30', updatedAt: AT });
    const h1 = await call<HistoryEntry[]>(`GET ${API}/history?cardId=${card.id}`);
    expect(h1[0]).toMatchObject({ action: 'update', by: 'Demo Manager A' });
    expect(h1[0].changes.map((c) => c.field)).toEqual(['owner', 'collab']);
    await call(`PATCH ${API}/cards/${card.id}`, { collab: 'active' });
    expect(await call<HistoryEntry[]>(`GET ${API}/history?cardId=${card.id}`)).toHaveLength(h1.length);
    await expect(call(`PATCH ${API}/cards/card-999`, { note: 'x' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call(`PATCH ${API}/cards/${card.id}`, { source: 'news' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'source:unknown-field' });
  });
  it('사용자 정의 필드 값: 선택지에 없으면 거부, 빈 값이면 지운다', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project Sample 01', custom: { 'fld-001': 'PC' } });
    await expect(call(`PATCH ${API}/cards/card-001`, { custom: { 'fld-001': 'Console' } })).rejects.toMatchObject({ code: 'VALIDATION' });
    const snap = await call<Snapshot>(`PATCH ${API}/cards/card-001`, { custom: { 'fld-001': '' } });
    expect(snap.after?.custom).toEqual({});
  });
  it('생성: 선공개 시작일이 공개 예정일보다 늦으면 earlyDate 오류, 같거나 한쪽이 비면 만든다', async () => {
    const { call } = setup('empty');
    await expect(call(`POST ${API}/cards`, { title: 'Project A 01', date: '2026-08-10', earlyDate: '2026-08-11' })).rejects.toMatchObject({
      code: 'VALIDATION',
      // 코드 변경(#66): 날짜 순서 오류는 전용 코드 after-date(화면이 전용 문구를 보인다).
      message: 'earlyDate:after-date',
    });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toEqual([]);
    await call(`POST ${API}/cards`, { title: 'Project A 01', date: '2026-08-10', earlyDate: '2026-08-10' });
    await call(`POST ${API}/cards`, { title: 'Project B 02', earlyDate: '2026-08-11' });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toHaveLength(2);
  });
  it('패치: 날짜나 선공개 시작일을 바꿔 순서가 어긋나면 earlyDate 오류, 날짜를 건드리지 않는 패치는 막지 않는다', async () => {
    const { call, store } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01', date: '2026-08-10', earlyDate: '2026-08-01' });
    // 코드 변경(#66): 날짜 순서 오류는 전용 코드 after-date(화면이 전용 문구를 보인다).
    await expect(call(`PATCH ${API}/cards/card-001`, { earlyDate: '2026-08-11' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'earlyDate:after-date' });
    await expect(call(`PATCH ${API}/cards/card-001`, { date: '2026-07-31' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'earlyDate:after-date' });
    expect((await call<BoardData>(`GET ${API}/board`)).cards[0]).toMatchObject({ date: '2026-08-10', earlyDate: '2026-08-01' });
    await call(`PATCH ${API}/cards/card-001`, { date: '2026-08-20', earlyDate: '2026-08-15' });
    await call(`PATCH ${API}/cards/card-001`, { date: '' });
    // 이미 어긋난 카드(예전 상태)라도 날짜와 상관없는 패치는 받는다.
    const s = (await store.get<LcState>(STATE_KEY))!;
    s.cards[0] = { ...s.cards[0], date: '2026-08-01', earlyDate: '2026-08-15' };
    await store.set(STATE_KEY, s);
    await expect(call<Snapshot>(`PATCH ${API}/cards/card-001`, { note: 'memo' })).resolves.toMatchObject({ after: { note: 'memo' } });
  });
  it('상품 ID·링크 형식: 생성·패치에서 틀리면 거부, 빈 값은 지운다', async () => {
    const { call } = setup('empty');
    await expect(call(`POST ${API}/cards`, { title: 'Project A 01', productId: 'pid-1', link: 'store/x' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'productId:invalid-value,link:invalid-value',
    });
    await call(`POST ${API}/cards`, { title: 'Project A 01', productId: 'pid-1234', link: 'vstore/project-a-01' });
    await expect(call(`PATCH ${API}/cards/card-001`, { link: 'vstore/A' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'link:invalid-value' });
    const snap = await call<Snapshot>(`PATCH ${API}/cards/card-001`, { productId: '', link: '' });
    expect(snap.after).toMatchObject({ productId: '', link: '' });
  });
  it('상품 ID·링크는 카드마다 고유: 다른 카드가 쓰는 값이면 생성·패치를 거부하고, 빈 값과 자기 값은 막지 않는다', async () => {
    const { call, store } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01', productId: 'pid-1234', link: 'vstore/project-a-01' });
    await expect(call(`POST ${API}/cards`, { title: 'Project B 02', productId: 'pid-1234', link: 'vstore/project-a-01' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'productId:duplicate,link:duplicate',
    });
    await expect(call(`POST ${API}/cards`, { title: 'Project B 02', link: 'vstore/project-a-01' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'link:duplicate',
    });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toHaveLength(1);
    // 빈 값은 겹쳐도 된다.
    await call(`POST ${API}/cards`, { title: 'Project B 02' });
    await expect(call<Snapshot>(`POST ${API}/cards`, { title: 'Project C 03', productId: '', link: '' })).resolves.toMatchObject({ after: { id: 'card-003' } });
    await expect(call(`PATCH ${API}/cards/card-002`, { productId: 'pid-1234' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'productId:duplicate' });
    await expect(call(`PATCH ${API}/cards/card-002`, { link: 'vstore/project-a-01', note: 'memo' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'link:duplicate',
    });
    expect((await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.id === 'card-002')).toMatchObject({ productId: '', link: '', note: '' });
    expect(await call<HistoryEntry[]>(`GET ${API}/history?cardId=card-002`)).toHaveLength(1);
    // 자기 값을 그대로 다시 보내는 패치는 받는다.
    await expect(call<Snapshot>(`PATCH ${API}/cards/card-001`, { productId: 'pid-1234', note: 'memo' })).resolves.toMatchObject({
      after: { productId: 'pid-1234', note: 'memo' },
    });
    // 이미 겹친 예전 카드(옛 상태)라도 키를 바꾸지 않는 패치는 막지 않는다.
    const s = (await store.get<LcState>(STATE_KEY))!;
    s.cards = s.cards.map((c) => (c.id === 'card-002' ? { ...c, productId: 'pid-1234' } : c));
    await store.set(STATE_KEY, s);
    await expect(call<Snapshot>(`PATCH ${API}/cards/card-002`, { productId: 'pid-1234', note: 'old' })).resolves.toMatchObject({
      after: { productId: 'pid-1234', note: 'old' },
    });
  });
});

describe('일괄 작업·되돌림', () => {
  it('일괄 담당 변경: 실제로 바뀐 카드만 앞뒤 모습을 돌려준다', async () => {
    const { call } = setup('empty');
    for (const title of ['Project A 01', 'Project B 02']) await call(`POST ${API}/cards`, { title });
    await call(`PATCH ${API}/cards/card-002`, { owner: 'Demo Manager B' });
    const res = await call<{ items: Snapshot[] }>(`POST ${API}/cards/bulk`, { ids: ['card-001', 'card-002'], patch: { owner: 'Demo Manager B' } });
    expect(res.items.map((i) => i.id)).toEqual(['card-001']);
    expect(res.items[0].after?.owner).toBe('Demo Manager B');
  });
  it('일괄 삭제: 없는 id 가 섞이면 아무것도 바꾸지 않는다', async () => {
    const { call } = setup('empty');
    for (const title of ['Project A 01', 'Project B 02']) await call(`POST ${API}/cards`, { title });
    await expect(call(`POST ${API}/cards/bulk`, { ids: ['card-001', 'card-999'], remove: true })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toHaveLength(2);
    const res = await call<{ items: Snapshot[] }>(`POST ${API}/cards/bulk`, { ids: ['card-001'], remove: true });
    expect(res.items[0]).toMatchObject({ id: 'card-001', after: null });
    expect((await call<BoardData>(`GET ${API}/board`)).cards.map((c) => c.id)).toEqual(['card-002']);
    expect((await call<HistoryEntry[]>(`GET ${API}/history?cardId=card-001`))[0].action).toBe('delete');
  });
  it('일괄 요청 검증: 빈 ids·빈 패치', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01' });
    await expect(call(`POST ${API}/cards/bulk`, { ids: [] })).rejects.toMatchObject({ code: 'VALIDATION', message: 'ids:invalid-value' });
    await expect(call(`POST ${API}/cards/bulk`, { ids: ['card-001'], patch: {} })).rejects.toMatchObject({ code: 'VALIDATION', message: 'patch:required' });
  });
  it('일괄 패치는 담당(owner)만 받는다: 다른 필드가 섞이면 아무것도 바꾸지 않는다', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01' });
    for (const patch of [
      { note: 'x' }, { owner: 'Demo Manager B', collab: 'active' }, { custom: { 'fld-001': 'PC' } }, { productId: 'pid-1234' }, { link: 'vstore/project-a-01' },
    ]) {
      await expect(call(`POST ${API}/cards/bulk`, { ids: ['card-001'], patch })).rejects.toMatchObject({ code: 'VALIDATION', message: 'patch:invalid-value' });
    }
    expect((await call<BoardData>(`GET ${API}/board`)).cards[0]).toMatchObject({ owner: '', note: '', collab: 'undecided', custom: {} });
  });
  it('되돌림: 앞 모습으로 되살리고 이력은 restore, 지운 카드도 되살린다', async () => {
    const { call } = setup('empty');
    const created = await call<Snapshot>(`POST ${API}/cards`, { title: 'Project A 01', note: 'first' });
    const edited = await call<Snapshot>(`PATCH ${API}/cards/card-001`, { note: 'second', collab: 'active' });
    await call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: edited.before }] });
    let board = await call<BoardData>(`GET ${API}/board`);
    expect(board.cards[0]).toMatchObject({ note: 'first', collab: 'undecided', statusSince: created.after!.statusSince });
    await call(`POST ${API}/cards/bulk`, { ids: ['card-001'], remove: true });
    await call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: created.after }] });
    board = await call<BoardData>(`GET ${API}/board`);
    expect(board.cards.map((c) => c.id)).toEqual(['card-001']);
    const h = await call<HistoryEntry[]>(`GET ${API}/history?cardId=card-001`);
    expect(h.map((e) => e.action)).toEqual(['restore', 'delete', 'restore', 'update', 'create']);
    expect((await call<Snapshot>(`POST ${API}/cards`, { title: 'Project B 02' })).after?.id).toBe('card-002');
  });
  it('되돌림 검증: 형식이 틀린 항목이 있으면 아무것도 바꾸지 않는다', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01' });
    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: null }, { id: 'x', card: null }] })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toHaveLength(1);
  });
  it('되돌림: 지금 필드 정의에 맞지 않는 사용자 정의 값(빠진 선택지)은 버리고 나머지는 되돌린다', async () => {
    const { call, store } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01', note: 'first', custom: { 'fld-001': 'PC' } });
    const edited = await call<Snapshot>(`PATCH ${API}/cards/card-001`, { note: 'second' });
    const s = (await store.get<LcState>(STATE_KEY))!;
    s.fields = s.fields.map((f) => (f.id === 'fld-001' ? { ...f, options: f.options.filter((o) => o !== 'PC') } : f));
    await store.set(STATE_KEY, s);
    await expect(call<{ count: number }>(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: edited.before }] })).resolves.toEqual({ count: 1 });
    const card = (await call<BoardData>(`GET ${API}/board`)).cards[0];
    expect(card).toMatchObject({ note: 'first', custom: {} });
  });
  it('필드 단위 실행 취소·다시 실행: 스냅숏에서 바뀐 필드만 되돌리고 그 사이 다른 편집은 남긴다', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01', owner: 'Demo Manager A', note: 'first' });
    const s1 = await call<Snapshot>(`PATCH ${API}/cards/card-001`, { owner: 'Demo Manager B' });
    await call(`PATCH ${API}/cards/card-001`, { note: 'later edit' });
    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: s1.before, from: s1.after }] })).resolves.toEqual({ count: 1 });
    expect((await call<BoardData>(`GET ${API}/board`)).cards[0]).toMatchObject({ owner: 'Demo Manager A', note: 'later edit' });
    let h = await call<HistoryEntry[]>(`GET ${API}/history?cardId=card-001`);
    expect(h[0]).toMatchObject({ action: 'restore', by: 'Demo Manager A' });
    expect(h[0].changes).toEqual([{ field: 'owner', from: 'Demo Manager B', to: 'Demo Manager A' }]);
    await call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: s1.after, from: s1.before }] });
    expect((await call<BoardData>(`GET ${API}/board`)).cards[0]).toMatchObject({ owner: 'Demo Manager B', note: 'later edit' });
    h = await call<HistoryEntry[]>(`GET ${API}/history?cardId=card-001`);
    expect(h[0].changes).toEqual([{ field: 'owner', from: 'Demo Manager A', to: 'Demo Manager B' }]);
    // 스냅숏 앞뒤가 같거나 지금 카드가 이미 그 값이면 건너뛴다.
    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: s1.after, from: s1.after }] })).resolves.toEqual({ count: 0 });
    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: s1.after, from: s1.before }] })).resolves.toEqual({ count: 0 });
  });
  it('필드 단위 되돌림: 사용자 정의 필드 하나만 바뀐 스냅숏', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01', note: 'first', custom: { 'fld-001': 'PC' } });
    const s1 = await call<Snapshot>(`PATCH ${API}/cards/card-001`, { custom: { 'fld-001': 'Mobile' } });
    await call(`PATCH ${API}/cards/card-001`, { note: 'later edit' });
    await call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: s1.before, from: s1.after }] });
    expect((await call<BoardData>(`GET ${API}/board`)).cards[0]).toMatchObject({ note: 'later edit', custom: { 'fld-001': 'PC' } });
    const h = await call<HistoryEntry[]>(`GET ${API}/history?cardId=card-001`);
    expect(h[0]).toMatchObject({ action: 'restore', changes: [{ field: 'custom:fld-001', from: 'Mobile', to: 'PC' }] });
  });
  it('필드 단위 되돌림: 지금 카드가 없거나 from 이 null 이면 카드 통째로 되살린다', async () => {
    const { call } = setup('empty');
    const created = await call<Snapshot>(`POST ${API}/cards`, { title: 'Project A 01', note: 'first' });
    const removed = await call<{ items: Snapshot[] }>(`POST ${API}/cards/bulk`, { ids: ['card-001'], remove: true });
    await call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: removed.items[0].before, from: removed.items[0].after }] });
    expect((await call<BoardData>(`GET ${API}/board`)).cards[0]).toMatchObject({ id: 'card-001', note: 'first' });
    await call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: created.before, from: created.after }] });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toEqual([]);
    await call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: created.after, from: created.before }] });
    expect((await call<BoardData>(`GET ${API}/board`)).cards[0]).toMatchObject({ id: 'card-001', note: 'first' });
  });
  it('되돌림은 날짜 순서·상품 ID·링크 형식을 검사하지 않는다(예전 모습 그대로)', async () => {
    const { call } = setup('empty');
    const created = await call<Snapshot>(`POST ${API}/cards`, { title: 'Project A 01', date: '2026-08-10' });
    const old: Card = { ...created.after!, earlyDate: '2026-08-20', productId: 'legacy-01', link: 'old/link' };
    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: old, from: created.after }] })).resolves.toEqual({ count: 1 });
    expect((await call<BoardData>(`GET ${API}/board`)).cards[0]).toMatchObject({ earlyDate: '2026-08-20', productId: 'legacy-01', link: 'old/link' });
  });
  it('필드 단위 되돌림도 상품 ID·링크 고유 규칙을 지킨다: 같은 요청으로 함께 바꾸는 카드끼리는 막지 않는다', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01', productId: 'pid-1234' });
    await call(`POST ${API}/cards`, { title: 'Project B 02' });
    const s1 = await call<Snapshot>(`PATCH ${API}/cards/card-001`, { productId: '' });
    const s2 = await call<Snapshot>(`PATCH ${API}/cards/card-002`, { productId: 'pid-1234' });
    // 두 작업을 한 번에 실행 취소: card-001 이 되찾는 값은 지금 card-002 가 쓰지만 card-002 도 같은 요청으로 비워진다.
    const undo = [{ id: 'card-001', card: s1.before, from: s1.after }, { id: 'card-002', card: s2.before, from: s2.after }];
    await expect(call(`POST ${API}/cards/apply`, { items: undo })).resolves.toEqual({ count: 2 });
    expect((await call<BoardData>(`GET ${API}/board`)).cards.map((c) => [c.id, c.productId])).toEqual([['card-001', 'pid-1234'], ['card-002', '']]);
    // 하나만 다시 실행하면 그 값은 다른 카드(card-001)가 쓰고 있으므로 비우고 알린다.
    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-002', card: s2.after, from: s2.before }] })).resolves.toEqual({
      count: 0,
      clearedKeys: [{ id: 'card-002', fields: ['productId'] }],
    });
    expect((await call<BoardData>(`GET ${API}/board`)).cards.map((c) => [c.id, c.productId])).toEqual([['card-001', 'pid-1234'], ['card-002', '']]);
  });
  it('되돌림 검증: 같은 id 가 두 번이면 거부, from 의 id 가 다르면 거부', async () => {
    const { call } = setup('empty');
    const created = await call<Snapshot>(`POST ${API}/cards`, { title: 'Project A 01' });
    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: null }, { id: 'card-001', card: null }] })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'items:duplicate',
    });
    await expect(
      call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: created.after, from: { ...created.after, id: 'card-002' } }] }),
    ).rejects.toMatchObject({ code: 'VALIDATION', message: 'from:invalid-value' });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toHaveLength(1);
  });
  it('되살릴 때 출처·상태 시작일을 원래대로', async () => {
    const { call } = setup();
    const board = await call<BoardData>(`GET ${API}/board`);
    const card = board.cards.find((c) => c.source !== 'manual' && c.statusSince < board.today)!;
    expect(card).toBeDefined();
    const removed = await call<{ items: Snapshot[] }>(`POST ${API}/cards/bulk`, { ids: [card.id], remove: true });
    await call(`POST ${API}/cards/apply`, { items: [{ id: card.id, card: removed.items[0].before, from: null }] });
    const back = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.id === card.id)!;
    expect(back).toMatchObject({ source: card.source, statusSince: card.statusSince });
  });
  it('일괄 담당 변경·삭제·되돌림: 대상 카드마다 이력이 남고 바꾼 사람은 데모 사용자', async () => {
    const { call } = setup();
    const board = await call<BoardData>(`GET ${API}/board`);
    expect(board.actor).toBe('Demo Manager A');
    const ids = board.cards.filter((c) => c.owner !== 'Demo Manager B').slice(0, 3).map((c) => c.id);
    expect(ids).toHaveLength(3);
    await call(`POST ${API}/cards/bulk`, { ids, patch: { owner: 'Demo Manager B' } });
    for (const id of ids) {
      const h = await call<HistoryEntry[]>(`GET ${API}/history?cardId=${id}`);
      expect(h[0]).toMatchObject({ action: 'update', by: board.actor, changes: [{ field: 'owner', to: 'Demo Manager B' }] });
    }
    const removed = await call<{ items: Snapshot[] }>(`POST ${API}/cards/bulk`, { ids, remove: true });
    for (const id of ids) expect((await call<HistoryEntry[]>(`GET ${API}/history?cardId=${id}`))[0]).toMatchObject({ action: 'delete', by: board.actor });
    await call(`POST ${API}/cards/apply`, { items: removed.items.map((i) => ({ id: i.id, card: i.before, from: i.after })) });
    for (const id of ids) expect((await call<HistoryEntry[]>(`GET ${API}/history?cardId=${id}`))[0]).toMatchObject({ action: 'restore', by: board.actor });
  });
  it('같은 카드의 다른 필드를 동시에 패치해도 두 값이 모두 남는다(잠금)', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/cards`, { title: 'Project A 01' });
    await Promise.all([call(`PATCH ${API}/cards/card-001`, { note: 'n1' }), call(`PATCH ${API}/cards/card-001`, { owner: 'Demo Manager B' })]);
    expect((await call<BoardData>(`GET ${API}/board`)).cards[0]).toMatchObject({ note: 'n1', owner: 'Demo Manager B' });
    expect(await call<HistoryEntry[]>(`GET ${API}/history?cardId=card-001`)).toHaveLength(3);
  });
  it('전체 이력은 최신 먼저', async () => {
    const { call } = setup();
    const all = await call<HistoryEntry[]>(`GET ${API}/history`);
    expect(all.length).toBeGreaterThan(0);
    for (let i = 1; i < all.length; i++) expect(all[i - 1].at >= all[i].at).toBe(true);
  });
});
