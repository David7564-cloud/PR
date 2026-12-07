import { describe, expect, it } from 'vitest';
import { createMockLLM } from '@shared/engine/llm';
import {
  API, type ApprovalInput, type BoardData, type Card, type FeedItem, type HistoryEntry, type InboxItem, type JobRunRecord, type JobsData, type LcState,
  type Snapshot,
} from '../domain';
import { EXTRACT_TASK } from '../extract';
import { STATE_KEY } from '../handlers';
import { withoutTakenKeys } from '../inbox-handlers';
import type { Candidate } from '../merge';
import { setup } from './api-helpers';
import { FAST_LLM, makeCard } from './helpers';

interface InboxData { items: InboxItem[]; pending: Record<'store' | 'news' | 'meeting', number> }
type Call = ReturnType<typeof setup>['call'];

const inbox = (call: Call) => call<InboxData>(`GET ${API}/inbox`);
const run = (call: Call, id: string) => call<{ run: JobRunRecord; jobs: JobsData }>(`POST ${API}/jobs/${id}/run`);
/** 추출 결과를 사람이 그대로 확인했다고 보고 승인 값으로 바꾼다. */
function approvalOf(item: InboxItem): ApprovalInput {
  const ex = item.extraction;
  if (!ex?.ok) throw new Error('추출 성공 항목이 아닙니다');
  return { kind: ex.kind, title: ex.title, partner: ex.partner ?? '', date: ex.date, productId: ex.productId ?? '', link: ex.link ?? '' };
}
async function extractAll(call: Call): Promise<InboxItem[]> {
  for (const i of (await inbox(call)).items.filter((x) => x.status === 'new')) await call(`POST ${API}/inbox/${i.id}/extract`);
  return (await inbox(call)).items;
}

describe('잡과 수신함', () => {
  it('처음에는 수신함이 비고 원천마다 소식 8건이 남아 있다', async () => {
    const { call } = setup();
    expect(await inbox(call)).toEqual({ items: [], pending: { store: 8, news: 8, meeting: 8 } });
  });
  it('원천 잡을 실행하면 그 원천 소식 5건이 들어오고 가상 시계가 1분 나아간다', async () => {
    const { call } = setup();
    const before = await call<JobsData>(`GET ${API}/jobs`);
    const { run: r, jobs } = await run(call, 'store-feed');
    expect(r).toMatchObject({ jobId: 'store-feed', status: 'success', attempts: 1, change: { kind: 'imported', count: 5 } });
    expect(Date.parse(jobs.clock) - Date.parse(before.clock)).toBe(60_000);
    const data = await inbox(call);
    expect(data.items).toHaveLength(5);
    expect(data.items.every((i) => i.source === 'store' && i.status === 'new')).toBe(true);
    expect(data.pending).toEqual({ store: 3, news: 8, meeting: 8 });
    expect(jobs.jobs.find((j) => j.id === 'store-feed')?.last?.id).toBe(r.id);
  });
  it('병합·할 일 잡은 소식을 가져오지 않고 건수만 남긴다', async () => {
    const { call } = setup();
    expect((await run(call, 'merge-check')).run.change?.kind).toBe('matched');
    const todo = (await run(call, 'todo-digest')).run.change;
    expect(todo?.kind).toBe('todo');
    expect(todo?.count).toBeGreaterThan(0);
    expect((await inbox(call)).items).toEqual([]);
  });
  it('병합 점검은 아직 처리하지 않은(추출됨) 일치 항목만 센다', async () => {
    const { call } = setup();
    await run(call, 'store-feed');
    const matched = (await extractAll(call)).filter((i) => i.status === 'extracted' && i.match !== null);
    expect(matched.length).toBeGreaterThan(0);
    expect((await run(call, 'merge-check')).run.change).toEqual({ kind: 'matched', count: matched.length });
    for (const i of matched) await call(`POST ${API}/inbox/${i.id}/approve`, approvalOf(i));
    const left = (await inbox(call)).items.filter((i) => i.status === 'extracted' && i.match !== null).length;
    expect((await run(call, 'merge-check')).run.change).toEqual({ kind: 'matched', count: left });
    expect(left).toBe(0);
  });
  it('없는 잡은 NOT_FOUND', async () => {
    const { call } = setup();
    await expect(run(call, 'nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('추출·승인·반려', () => {
  it('겹치는 스토어 소식은 상품 ID 로 기존 카드와 맞고, 승인하면 빈칸만 채운다', async () => {
    const { call } = setup();
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    await run(call, 'store-feed');
    const items = await extractAll(call);
    const hit = items.find((i) => i.match !== null)!;
    expect(hit.status).toBe('extracted');
    expect(hit.match?.by).toBe('product-id');
    const before = cards.find((c) => c.id === hit.match!.cardId)!;
    const res = await call<{ item: InboxItem; card: Card; merged: boolean }>(`POST ${API}/inbox/${hit.id}/approve`, approvalOf(hit));
    expect(res.merged).toBe(true);
    expect(res.item).toMatchObject({ status: 'approved', cardId: before.id });
    expect(res.item.merged).toContain('link');
    expect(res.card).toMatchObject({ collab: before.collab, owner: before.owner, date: before.date, source: before.source, link: approvalOf(hit).link });
    expect(res.card.note).toContain(`[store ${hit.date}]`);
    const history = await call<HistoryEntry[]>(`GET ${API}/history?cardId=${before.id}`);
    expect(history[0]).toMatchObject({ action: 'merge', by: '' });
  });
  it('맞은 카드의 빈 국가를 파트너 국가로 채우면 채운 빈칸 목록에도 country 가 들어간다', async () => {
    const { call } = setup();
    await run(call, 'store-feed');
    const hit = (await extractAll(call)).find((i) => i.match !== null)!;
    const { cards, partners } = await call<BoardData>(`GET ${API}/board`);
    const target = cards.find((c) => c.id === hit.match!.cardId)!;
    const country = partners.find((p) => p.name === target.partner)?.country ?? '';
    expect(country).not.toBe('');
    await call(`PATCH ${API}/cards/${target.id}`, { country: '' });
    const res = await call<{ item: InboxItem; card: Card; merged: boolean }>(`POST ${API}/inbox/${hit.id}/approve`, approvalOf(hit));
    expect(res.card.country).toBe(country);
    expect(res.item.merged).toContain('country');
    const history = await call<HistoryEntry[]>(`GET ${API}/history?cardId=${target.id}`);
    expect(history[0].changes.map((c) => c.field)).toContain('country');
  });
  it('맞는 카드가 없으면 자동수집 구간의 미판단 새 카드를 만든다', async () => {
    const { call } = setup();
    await run(call, 'store-feed');
    const items = await extractAll(call);
    const fresh = items.find((i) => i.status === 'extracted' && i.match === null)!;
    const res = await call<{ item: InboxItem; card: Card; merged: boolean }>(`POST ${API}/inbox/${fresh.id}/approve`, approvalOf(fresh));
    expect(res.merged).toBe(false);
    expect(res.card).toMatchObject({ id: 'card-041', source: 'store', collab: 'undecided', title: approvalOf(fresh).title });
    expect(res.card.country).not.toBe('');
    const history = await call<HistoryEntry[]>(`GET ${API}/history?cardId=card-041`);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ action: 'create', by: '' });
  });
  it('새 카드에는 다른 카드(종류 무관)가 이미 쓰는 상품 ID·링크를 넣지 않는다', () => {
    const cards = [
      makeCard({ id: 'card-001', kind: 'update', productId: 'pid-1000', link: 'vstore/a' }),
      makeCard({ id: 'card-002', kind: 'release', productId: 'pid-2000', link: '' }),
    ];
    const c: Candidate = {
      kind: 'release', title: 'Project Nova 01', partner: '', date: '', productId: 'pid-1000', link: 'vstore/a', source: 'news', feedDate: '2026-06-20',
    };
    expect(withoutTakenKeys(c, cards)).toEqual({ ...c, productId: '', link: '' });
    expect(withoutTakenKeys({ ...c, productId: 'pid-3000', link: 'vstore/b' }, cards)).toEqual({ ...c, productId: 'pid-3000', link: 'vstore/b' });
    expect(withoutTakenKeys({ ...c, productId: '', link: '' }, [makeCard({ productId: '', link: '' })])).toEqual({ ...c, productId: '', link: '' });
  });
  it('반려하면 카드가 생기지 않고, 처리한 항목은 다시 승인할 수 없다', async () => {
    const { call } = setup();
    await run(call, 'store-feed');
    const [first] = (await inbox(call)).items;
    expect((await call<InboxItem>(`POST ${API}/inbox/${first.id}/reject`)).status).toBe('rejected');
    await expect(call(`POST ${API}/inbox/${first.id}/approve`, { title: 'Project Tide 01' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toHaveLength(40);
  });
  it('승인한 항목은 다시 승인하거나 반려할 수 없다(INVALID_STATE)', async () => {
    const { call } = setup();
    await run(call, 'store-feed');
    const [first] = (await extractAll(call)).filter((i) => i.status === 'extracted');
    await call(`POST ${API}/inbox/${first.id}/approve`, approvalOf(first));
    await expect(call(`POST ${API}/inbox/${first.id}/approve`, approvalOf(first))).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${API}/inbox/${first.id}/reject`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect((await inbox(call)).items.find((i) => i.id === first.id)?.status).toBe('approved');
  });
  it('병합하면 카드 updatedAt 이 바뀌고 승인 응답의 match.by 는 일치 방법이다', async () => {
    const { call } = setup();
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    await run(call, 'store-feed');
    const hit = (await extractAll(call)).find((i) => i.match !== null)!;
    const before = cards.find((c) => c.id === hit.match!.cardId)!;
    const res = await call<{ item: InboxItem; card: Card; merged: boolean }>(`POST ${API}/inbox/${hit.id}/approve`, approvalOf(hit));
    expect(res.card.updatedAt).not.toBe(before.updatedAt);
    expect(res.card.updatedAt).toBe('2026-07-01T09:00:00.000Z');
    expect(res.item.match).toEqual({ cardId: before.id, title: before.title, by: 'product-id' });
  });
  it('바뀌는 값이 없는 병합은 이력을 남기지 않고 카드도 그대로 둔다', async () => {
    const { call } = setup();
    await run(call, 'store-feed');
    const hit = (await extractAll(call)).find((i) => i.match !== null)!;
    const tag = `[${hit.source} ${hit.date}]`;
    const target = (await call<{ after: Card }>(`PATCH ${API}/cards/${hit.match!.cardId}`, { note: tag })).after;
    expect(target.partner && target.date && target.productId && target.country).toBeTruthy();
    const historyBefore = await call<HistoryEntry[]>(`GET ${API}/history?cardId=${target.id}`);
    const body: ApprovalInput = { kind: null, title: target.title, partner: '', date: '', productId: target.productId, link: '' };
    const res = await call<{ item: InboxItem; card: Card; merged: boolean }>(`POST ${API}/inbox/${hit.id}/approve`, body);
    expect(res).toMatchObject({ merged: true, item: { status: 'approved', cardId: target.id, merged: [] } });
    expect(res.card).toEqual(target);
    expect(await call<HistoryEntry[]>(`GET ${API}/history?cardId=${target.id}`)).toEqual(historyBefore);
  });
  it('승인 값 검증: 제목 필수, 날짜는 빈 값이나 실제 날짜', async () => {
    const { call } = setup();
    await run(call, 'store-feed');
    const [first] = await extractAll(call);
    await expect(call(`POST ${API}/inbox/${first.id}/approve`, { ...approvalOf(first), title: ' ' })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call(`POST ${API}/inbox/${first.id}/approve`, { ...approvalOf(first), date: '2026-13-01' })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
  it('승인 값 상품 ID·링크: 카드 API 와 같은 형식만 받고 빈 값은 허용한다', async () => {
    const { call } = setup();
    await run(call, 'store-feed');
    const fresh = (await extractAll(call)).find((i) => i.status === 'extracted' && i.match === null)!;
    await expect(call(`POST ${API}/inbox/${fresh.id}/approve`, { ...approvalOf(fresh), productId: 'pid-12' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'productId:invalid-value',
    });
    await expect(call(`POST ${API}/inbox/${fresh.id}/approve`, { ...approvalOf(fresh), link: 'vstore/Bad' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'link:invalid-value',
    });
    const res = await call<{ card: Card }>(`POST ${API}/inbox/${fresh.id}/approve`, { ...approvalOf(fresh), productId: '', link: '' });
    expect(res.card).toMatchObject({ productId: '', link: '' });
  });
  it('승인 값 종류: 없으면 신규 출시, null 은 받되 새 카드는 신규 출시, 목록 밖 값은 거부', async () => {
    const { call } = setup();
    await run(call, 'store-feed');
    const fresh = (await extractAll(call)).filter((i) => i.status === 'extracted' && i.match === null);
    expect(fresh.length).toBeGreaterThanOrEqual(2);
    await expect(call(`POST ${API}/inbox/${fresh[0].id}/approve`, { ...approvalOf(fresh[0]), kind: 'x' })).rejects.toMatchObject({ code: 'VALIDATION' });
    const withNull = await call<{ card: Card; merged: boolean }>(`POST ${API}/inbox/${fresh[0].id}/approve`, { ...approvalOf(fresh[0]), kind: null });
    expect(withNull).toMatchObject({ merged: false, card: { kind: 'release' } });
    const { kind: _omit, ...noKind } = approvalOf(fresh[1]);
    expect((await call<{ card: Card }>(`POST ${API}/inbox/${fresh[1].id}/approve`, noKind)).card.kind).toBe('release');
  });
  it('시드 1: 업데이트 카드를 별칭으로 부르는 회의록 소식은 종류가 비고(null), 승인하면 그 카드에 합쳐진다(새 카드 없음)', async () => {
    const { call } = setup('normal', 1);
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    await run(call, 'meeting-feed');
    await run(call, 'meeting-feed');
    const items = await extractAll(call);
    const aliasOfUpdate = (title: string) => cards.find((c) => c.kind === 'update' && c.aliases.includes(title));
    const hit = items.find((i) => i.source === 'meeting' && i.extraction?.ok && aliasOfUpdate(i.extraction.title))!;
    expect(hit).toBeDefined();
    const target = aliasOfUpdate(approvalOf(hit).title)!;
    expect(approvalOf(hit)).toMatchObject({ title: 'Project Bloom 12', kind: null });
    expect(hit.match).toEqual({ cardId: target.id, title: target.title, by: 'name' });
    const res = await call<{ item: InboxItem; card: Card; merged: boolean }>(`POST ${API}/inbox/${hit.id}/approve`, approvalOf(hit));
    expect(res).toMatchObject({ merged: true, card: { id: target.id, kind: 'update' } });
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toHaveLength(cards.length);
  });
  it('AI 시뮬레이션 응답 모양이 틀리면 invalid-output 실패로 기록한다', async () => {
    const llm = createMockLLM({ seed: 42, ...FAST_LLM });
    llm.register(EXTRACT_TASK, () => ({ output: 'x', data: { nope: true } }));
    const { call } = setup('normal', 42, llm);
    await run(call, 'store-feed');
    const [first] = (await inbox(call)).items;
    const item = await call<InboxItem>(`POST ${API}/inbox/${first.id}/extract`);
    expect(item.status).toBe('failed');
    expect(item.extraction).toEqual({ ok: false, reason: 'invalid-output', confidence: 0, signals: [] });
  });
  it('실행 취소로 지운 카드를 되살릴 때 그 사이 다른 카드가 쓰게 된 상품 ID·링크는 비우고 응답에 알린다', async () => {
    const { call } = setup();
    const a = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.productId && c.link)!;
    expect(a).toBeDefined();
    const removed = await call<{ items: Snapshot[] }>(`POST ${API}/cards/bulk`, { ids: [a.id], remove: true });
    await run(call, 'store-feed');
    const fresh = (await extractAll(call)).find((i) => i.status === 'extracted' && i.match === null)!;
    const approved = await call<{ card: Card; merged: boolean }>(`POST ${API}/inbox/${fresh.id}/approve`, {
      ...approvalOf(fresh), productId: a.productId, link: a.link,
    });
    expect(approved).toMatchObject({ merged: false, card: { productId: a.productId, link: a.link } });
    const undo = { id: a.id, card: removed.items[0].before, from: removed.items[0].after };
    await expect(call(`POST ${API}/cards/apply`, { items: [undo] })).resolves.toEqual({
      count: 1,
      clearedKeys: [{ id: a.id, fields: ['productId', 'link'] }],
    });
    const cards = (await call<BoardData>(`GET ${API}/board`)).cards;
    expect(cards.find((c) => c.id === a.id)).toEqual({ ...a, productId: '', link: '', updatedAt: expect.any(String) as unknown as string });
    expect(cards.find((c) => c.id === approved.card.id)).toEqual(approved.card);
    const h = await call<HistoryEntry[]>(`GET ${API}/history?cardId=${a.id}`);
    expect(h[0].action).toBe('restore');
    expect(h[0].changes.map((c) => c.field)).not.toContain('productId');
  });
  it('필드 단위 실행 취소로 되찾는 상품 ID 를 그 사이 다른 카드가 쓰게 됐으면 비우고 응답에 알린다(나머지 필드는 되돌린다)', async () => {
    const { call } = setup();
    const a = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.productId && c.link)!;
    expect(a).toBeDefined();
    const op1 = await call<Snapshot>(`PATCH ${API}/cards/${a.id}`, { productId: '', note: 'undo check' });
    await run(call, 'store-feed');
    const fresh = (await extractAll(call)).find((i) => i.status === 'extracted' && i.match === null)!;
    const approved = await call<{ card: Card; merged: boolean }>(`POST ${API}/inbox/${fresh.id}/approve`, {
      ...approvalOf(fresh), productId: a.productId, link: '',
    });
    expect(approved).toMatchObject({ merged: false, card: { productId: a.productId } });
    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: a.id, card: op1.before, from: op1.after }] })).resolves.toEqual({
      count: 1,
      clearedKeys: [{ id: a.id, fields: ['productId'] }],
    });
    const cards = (await call<BoardData>(`GET ${API}/board`)).cards;
    expect(cards.find((c) => c.id === a.id)).toMatchObject({ productId: '', link: a.link, note: a.note });
    expect(cards.find((c) => c.id === approved.card.id)).toEqual(approved.card);
    const h = await call<HistoryEntry[]>(`GET ${API}/history?cardId=${a.id}`);
    expect(h[0]).toMatchObject({ action: 'restore', changes: [{ field: 'note', from: 'undo check', to: a.note }] });
  });
  it('다시 실행으로 만든 카드를 되살릴 때도 겹치는 키는 비우고, 같은 요청으로 함께 되살리는 카드끼리는 막지 않는다', async () => {
    const { call, store } = setup('empty');
    const created = await call<Snapshot>(`POST ${API}/cards`, { title: 'Project A 01', productId: 'pid-1234' });
    await call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: created.before, from: created.after }] });
    await call(`POST ${API}/cards`, { title: 'Project B 02', productId: 'pid-1234', link: 'vstore/b' });
    await expect(call(`POST ${API}/cards/apply`, { items: [{ id: 'card-001', card: created.after, from: created.before }] })).resolves.toEqual({
      count: 1,
      clearedKeys: [{ id: 'card-001', fields: ['productId'] }],
    });
    expect((await call<BoardData>(`GET ${API}/board`)).cards.map((c) => [c.id, c.productId])).toEqual([['card-001', ''], ['card-002', 'pid-1234']]);
    // 둘 다 지운 뒤 한 번에 되살리면(일괄 삭제 실행 취소) 서로의 키 때문에 비우지 않는다.
    // 동작 변경(#67): 패치는 이제 다른 카드가 쓰는 상품 ID 를 거부한다. 키가 겹친 두 카드는 예전 데이터로 보고 저장소에 직접 만든다.
    await expect(call(`PATCH ${API}/cards/card-001`, { productId: 'pid-1234' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'productId:duplicate' });
    const s = (await store.get<LcState>(STATE_KEY))!;
    s.cards = s.cards.map((c) => (c.id === 'card-001' ? { ...c, productId: 'pid-1234' } : c));
    await store.set(STATE_KEY, s);
    const removed = await call<{ items: Snapshot[] }>(`POST ${API}/cards/bulk`, { ids: ['card-001', 'card-002'], remove: true });
    const undo = [...removed.items].reverse().map((s) => ({ id: s.id, card: s.before, from: s.after }));
    await expect(call(`POST ${API}/cards/apply`, { items: undo })).resolves.toEqual({ count: 2 });
    expect((await call<BoardData>(`GET ${API}/board`)).cards.map((c) => c.productId)).toEqual(['pid-1234', 'pid-1234']);
  });
  it('데이터 추가: 원천 잡이 가져갈 새 소식을 피드에 더한다', async () => {
    const { call } = setup();
    const item = await call<FeedItem>(`POST ${API}/feed`);
    expect(item).toMatchObject({ id: 'feed-add-001', source: 'store', date: '2026-06-30' });
    expect((await inbox(call)).pending.store).toBe(9);
  });
});

describe('오류 시나리오의 잡', () => {
  it('뉴스 잡은 세 번 시도해도 실패하고 연속 실패가 쌓인다, 회의록 잡은 멈춤', async () => {
    const { call } = setup('error');
    const start = await call<JobsData>(`GET ${API}/jobs`);
    expect(start.jobs.find((j) => j.id === 'news-feed')).toMatchObject({ failures: 2, health: 'failing' });
    expect(start.jobs.find((j) => j.id === 'meeting-feed')?.health).toBe('stalled');
    const { run: r, jobs } = await run(call, 'news-feed');
    expect(r).toMatchObject({ status: 'failed', attempts: 3, error: 'SIMULATED_TIMEOUT', change: null });
    expect(jobs.jobs.find((j) => j.id === 'news-feed')?.failures).toBe(3);
    expect((await inbox(call)).pending.news).toBe(8);
  });
  it('다른 잡은 짝수 번째 실행의 첫 시도만 실패하고 재시도로 성공한다', async () => {
    const { call } = setup('error');
    expect((await run(call, 'store-feed')).run).toMatchObject({ status: 'success', attempts: 1 });
    expect((await run(call, 'store-feed')).run).toMatchObject({ status: 'success', attempts: 2 });
  });
});
