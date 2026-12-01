import { describe, expect, it } from 'vitest';
import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { API, STATE_KEY, type MwState, type SnapshotData, type WatchData, type WatchItem } from '../domain';
import { channelPool, dailyRanking, initialState } from '../generator';
import { runsKey, worldFor } from '../handlers';
import { setup } from './api-helpers';

describe('스냅샷 조회', () => {
  it('기본값: 첫 외부 채널·최신 수집일, 전일 대비·판정·기준값', async () => {
    const { call, store } = setup();
    const d = await call<SnapshotData>(`GET ${API}/snapshot`);
    expect(d.channel).toEqual({ id: 'mkt-2', name: 'Vela Hub (Demo)' });
    expect(d.dates).toHaveLength(13);
    expect(d.date).toBe('2026-06-29');
    expect(d).toMatchObject({ prevDate: '2026-06-28', gapDays: 1, thresholds: { match: 0.8, review: 0.6 }, catalogStale: false });
    expect(d.rows.map((r) => r.itemId)).toEqual(dailyRanking(worldFor(42, 'normal'), 'mkt-2', '2026-06-29').map((r) => r.itemId));
    for (const r of d.rows) {
      if (r.prevRank !== null) expect(r.delta).toBe(r.prevRank - r.rank);
      expect(r.isNew).toBe(r.prevRank === null);
    }
    expect(d.rows.filter((r) => r.isNew).map((r) => r.itemId)).toEqual(d.diff.newEntries.map((e) => e.itemId));
    expect((await store.get<MwState>(STATE_KEY))?.seed).toBe(42);
  });
  it('채널·날짜 지정과 오류 코드', async () => {
    const { call } = setup();
    expect(await call<SnapshotData>(`GET ${API}/snapshot?channel=mkt-3&date=2026-06-20`)).toMatchObject({
      channel: { id: 'mkt-3' },
      date: '2026-06-20',
      prevDate: '2026-06-19',
    });
    await expect(call(`GET ${API}/snapshot?channel=mkt-9`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call(`GET ${API}/snapshot?date=2026-06-30`)).rejects.toMatchObject({ code: 'NOT_COLLECTED' });
  });
  it('오류 시나리오: 수집이 빠진 날 다음은 이틀 전과 비교하고 카탈로그 지연을 알린다', async () => {
    const { call } = setup('error');
    const d = await call<SnapshotData>(`GET ${API}/snapshot?date=2026-06-28`);
    expect(d).toMatchObject({ prevDate: '2026-06-26', gapDays: 2, catalogStale: true });
    expect(d.dates).not.toContain('2026-06-27');
  });
  it('빈 시나리오: 채널은 있지만 수집일·행이 없다', async () => {
    const { call } = setup('empty');
    const d = await call<SnapshotData>(`GET ${API}/snapshot`);
    expect(d).toMatchObject({ date: null, dates: [], rows: [], diff: { hasPrev: false } });
    expect(d.channels).toHaveLength(3);
  });
  // 저장소는 키트(DemoProvider)가 시드·시나리오를 바꿀 때마다 먼저 비운다. 그래서 seed·scenario 가 다른 상태·메타는
  // 이전 API 인스턴스의 늦은 요청뿐이다: 새 세계를 덮어쓰지 않고 INVALID_STATE 로 거부한다(다른 데모와 같은 규칙).
  it('다른 시드로 저장된 상태가 있으면 거부하고 상태·실행 이력을 건드리지 않는다', async () => {
    const { call, store } = setup();
    const other = { ...initialState(worldFor(7, 'normal')), watchlist: [{ itemId: 'ext-mkt-2-001', name: 'Old', addedAt: 'x' }] };
    await store.set(STATE_KEY, other);
    await expect(call(`GET ${API}/snapshot`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${API}/watchlist`, { itemId: 'ext-mkt-2-002', name: 'New' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get<MwState>(STATE_KEY)).toEqual(other);
    expect(await store.get(runsKey('rank-collect'))).toBeUndefined();
  });
  it('키트 메타가 다른 시드·시나리오면(비운 뒤 새 세계로 바뀐 저장소) 상태를 새로 만들지 않고 거부한다', async () => {
    const { call, store } = setup();
    await store.set(DEMO_META_KEY, { seed: 9, scenario: 'normal' });
    await expect(call(`GET ${API}/snapshot`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get(STATE_KEY)).toBeUndefined();
    expect(await store.get(runsKey('rank-collect'))).toBeUndefined();
    await store.set(DEMO_META_KEY, { seed: 42, scenario: 'normal' });
    await call(`GET ${API}/snapshot`);
    expect((await store.get<MwState>(STATE_KEY))?.seed).toBe(42);
    expect(await store.get(runsKey('rank-collect'))).toHaveLength(13);
  });
});

describe('관심 목록', () => {
  it('추가(중복은 그대로)·채널별 순위·스냅샷 표시·삭제', async () => {
    const { call } = setup();
    const top = (await call<SnapshotData>(`GET ${API}/snapshot`)).rows[0];
    const item = await call<WatchItem>(`POST ${API}/watchlist`, { itemId: top.itemId, name: top.name });
    expect(item).toEqual({ itemId: top.itemId, name: top.name, addedAt: '2026-06-30T08:00:00.000Z' });
    await call(`POST ${API}/watchlist`, { itemId: top.itemId, name: top.name });
    const view = await call<WatchData>(`GET ${API}/watchlist`);
    expect(view.items).toHaveLength(1);
    expect(view).toMatchObject({ date: '2026-06-29', limit: 20 });
    expect(view.items[0].ranks.map((r) => r.channelId)).toEqual(['mkt-2', 'mkt-3', 'mkt-4']);
    expect(view.items[0].ranks[0]).toMatchObject({ rank: 1, prevRank: top.prevRank });
    expect((await call<SnapshotData>(`GET ${API}/snapshot`)).rows[0].watched).toBe(true);
    await call(`DELETE ${API}/watchlist/${top.itemId}`);
    expect((await call<WatchData>(`GET ${API}/watchlist`)).items).toEqual([]);
    await expect(call(`DELETE ${API}/watchlist/${top.itemId}`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('외부 채널 항목에 없는 id 는 NOT_FOUND, 이름은 보낸 값이 아니라 채널 항목의 이름을 쓴다', async () => {
    const { call } = setup();
    await expect(call(`POST ${API}/watchlist`, { itemId: 'ext-mkt-2-999', name: 'Ghost' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const top = (await call<SnapshotData>(`GET ${API}/snapshot`)).rows[0];
    expect(await call<WatchItem>(`POST ${API}/watchlist`, { itemId: top.itemId, name: 'Made Up Name' })).toMatchObject({ itemId: top.itemId, name: top.name });
    expect((await call<WatchData>(`GET ${API}/watchlist`)).items.map((i) => i.name)).toEqual([top.name]);
    expect(await setup('empty').call(`GET ${API}/watchlist`)).toMatchObject({ items: [] });
    await expect(setup('empty').call(`POST ${API}/watchlist`, { itemId: top.itemId, name: top.name })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('같은 콘텐츠가 채널마다 다르게 적혀 있으면 보낸 이름이 그중 하나일 때 그 표기를 쓴다', async () => {
    const { call } = setup();
    const w = worldFor(42, 'normal');
    const title = w.titles.find((x) => x.marketIds.filter((m) => m !== 'mkt-1').length >= 2)!;
    const names = ['mkt-2', 'mkt-3', 'mkt-4'].flatMap((c) => channelPool(w, c).filter((i) => i.id === title.id).map((i) => i.name));
    const last = names[names.length - 1];
    expect((await call<WatchItem>(`POST ${API}/watchlist`, { itemId: title.id, name: last })).name).toBe(last);
  });
  it('검증과 한도(20개)', async () => {
    const { call } = setup();
    await expect(call(`POST ${API}/watchlist`, { itemId: '', name: '' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'itemId:required,name:required',
    });
    await expect(call(`POST ${API}/watchlist`, { itemId: 'Bad Id', name: 'x' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'itemId:invalid' });
    const rows = (await call<SnapshotData>(`GET ${API}/snapshot`)).rows;
    for (const r of rows.slice(0, 20)) await call(`POST ${API}/watchlist`, { itemId: r.itemId, name: r.name });
    await expect(call(`POST ${API}/watchlist`, { itemId: rows[20].itemId, name: rows[20].name })).rejects.toMatchObject({ code: 'LIMIT' });
  });
  it('추천 추가: 최신 스냅샷에서 아직 없는 미취급·확인 필요 항목을 순위순으로, 빈 시나리오는 NO_CANDIDATE', async () => {
    const { call } = setup();
    const rows = (await call<SnapshotData>(`GET ${API}/snapshot`)).rows.filter((r) => r.match.judgement !== 'carried');
    const first = await call<WatchItem>(`POST ${API}/watchlist/suggest`);
    const second = await call<WatchItem>(`POST ${API}/watchlist/suggest`);
    expect([first.itemId, second.itemId]).toEqual([rows[0].itemId, rows[1].itemId]);
    await expect(setup('empty').call(`POST ${API}/watchlist/suggest`)).rejects.toMatchObject({ code: 'NO_CANDIDATE' });
  });
});
