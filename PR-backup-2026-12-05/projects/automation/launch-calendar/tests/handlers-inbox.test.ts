import { describe, expect, it } from 'vitest';
import type { LLMProvider } from '@shared/engine/llm';
import {
  API, normalizeTitle, type BoardData, type Card, type FeedItem, type HistoryEntry, type InboxData, type InboxItem, type SyncResult,
} from '../domain';
import { extractSchedule } from '../extract';
import { initialState, makeExtraFeedItem } from '../generator';
import { worldFor } from '../handlers';
import { SYNC_BATCH } from '../inbox-handlers';
import { setup } from './api-helpers';
import { NOW, VALID_INPUT } from './helpers';

type Approved = { item: InboxItem; card: Card };

describe('피드 동기화', () => {
  it('정상: 한 번에 최대 5건씩, 다 가져오면 0건', async () => {
    const { call } = setup();
    const total = initialState(worldFor(42, 'normal'), NOW.toISOString()).feed.length;
    expect(total).toBeGreaterThan(0);
    let imported = 0;
    for (let run = 1; run <= 20; run++) {
      const r = await call<SyncResult>(`POST ${API}/sync`, { runIndex: run, attempt: 1 });
      expect(r.imported).toBeLessThanOrEqual(SYNC_BATCH);
      imported += r.imported;
      if (r.remaining === 0) break;
    }
    expect(imported).toBe(total);
    const inbox = await call<InboxData>(`GET ${API}/inbox`);
    expect(inbox.items).toHaveLength(total);
    expect(inbox.pendingFeed).toBe(0);
    expect(inbox.items.every((i) => i.status === 'new' && i.id === `inb-${i.feedId}`)).toBe(true);
    expect((await call<SyncResult>(`POST ${API}/sync`, { runIndex: 21, attempt: 1 })).imported).toBe(0);
  });
  it('오류 시나리오: 1차 시도는 항상 실패, 3번째 실행은 모든 시도 실패', async () => {
    const { call } = setup('error');
    await expect(call(`POST ${API}/sync`, { runIndex: 1, attempt: 1 })).rejects.toMatchObject({ code: 'SIMULATED_TIMEOUT' });
    await expect(call<SyncResult>(`POST ${API}/sync`, { runIndex: 1, attempt: 2 })).resolves.toMatchObject({ imported: expect.any(Number) });
    for (const attempt of [1, 2, 3]) {
      await expect(call(`POST ${API}/sync`, { runIndex: 3, attempt })).rejects.toMatchObject({ code: 'SIMULATED_TIMEOUT' });
    }
  });
  it('잘못된 실행 번호는 VALIDATION (숫자 타입 정수만 허용)', async () => {
    const { call } = setup();
    for (const body of [{ runIndex: 0, attempt: 1 }, { runIndex: true, attempt: '1' }, { runIndex: '1', attempt: 1 }, { runIndex: 1, attempt: 1.5 }, null]) {
      await expect(call(`POST ${API}/sync`, body)).rejects.toMatchObject({ code: 'VALIDATION' });
    }
  });
  it('데이터 추가는 피드에 소식을 하나 넣는다', async () => {
    const { call } = setup('empty');
    const item = await call<FeedItem>(`POST ${API}/feed`);
    expect(item).toMatchObject({ id: 'feed-001', date: '2026-06-30', source: 'news' });
    expect(await call<InboxData>(`GET ${API}/inbox`)).toEqual({ items: [], pendingFeed: 1 });
  });
});

/** 빈 시나리오 + 추가 소식 4건(완전·날짜 없음·날짜 여러 개·제목 없음)을 동기화한 상태. */
async function prepared() {
  const ctx = setup('empty');
  for (let i = 0; i < 4; i++) await ctx.call(`POST ${API}/feed`);
  const r = await ctx.call<SyncResult>(`POST ${API}/sync`, { runIndex: 1, attempt: 1 });
  expect(r).toEqual({ imported: 4, remaining: 0 });
  return ctx;
}

describe('추출', () => {
  it('성공·실패 사유와 상태 전이', async () => {
    const { call } = await prepared();
    const one = await call<InboxItem>(`POST ${API}/inbox/inb-feed-001/extract`);
    expect(one).toMatchObject({ status: 'extracted', extraction: { ok: true, confidence: 0.9 }, duplicates: [] });
    const two = await call<InboxItem>(`POST ${API}/inbox/inb-feed-002/extract`);
    expect(two).toMatchObject({ status: 'failed', extraction: { ok: false, reason: 'no-date' } });
    await expect(call(`POST ${API}/inbox/inb-feed-001/extract`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${API}/inbox/inb-none/extract`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('같은 제목의 카드가 있으면 중복 후보로 표시한다', async () => {
    const { call } = await prepared();
    const w = worldFor(42, 'empty');
    const expected = extractSchedule(makeExtraFeedItem(w, 1, w.endDate).text);
    if (!expected.ok) throw new Error('추가 소식 1번은 완전한 소식이어야 한다');
    await call(`POST ${API}/cards`, { ...VALID_INPUT, title: expected.title });
    const item = await call<InboxItem>(`POST ${API}/inbox/inb-feed-001/extract`);
    expect(item.duplicates).toEqual([{ cardId: 'card-001', title: expected.title, date: '2026-07-15', reason: 'same-title' }]);
  });
});

describe('승인·반려', () => {
  it('새 카드로 승인: 날짜로 단계를 정하고 수신함 경로로 이력을 남긴다. 두 번 승인할 수 없다', async () => {
    const { call } = await prepared();
    await call(`POST ${API}/inbox/inb-feed-001/extract`);
    const body = { mode: 'create', title: 'Approved Title 01', date: '2026-07-20', partner: '' };
    const r = await call<Approved>(`POST ${API}/inbox/inb-feed-001/approve`, body);
    expect(r.card).toMatchObject({ id: 'card-001', title: 'Approved Title 01', stage: 'preregister', source: 'inbox' });
    expect(r.item).toMatchObject({ status: 'approved', cardId: 'card-001' });
    expect(await call<HistoryEntry[]>(`GET ${API}/cards/card-001/history`)).toMatchObject([{ action: 'create', via: 'inbox' }]);
    await expect(call(`POST ${API}/inbox/inb-feed-001/approve`, body)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
  it('기존 카드 일정 갱신', async () => {
    const { call } = await prepared();
    await call(`POST ${API}/cards`, VALID_INPUT);
    await call(`POST ${API}/inbox/inb-feed-003/extract`);
    const r = await call<Approved>(`POST ${API}/inbox/inb-feed-003/approve`, { mode: 'update', cardId: 'card-001', date: '2026-08-01' });
    expect(r.card.date).toBe('2026-08-01');
    const history = await call<HistoryEntry[]>(`GET ${API}/cards/card-001/history`);
    expect(history[0]).toMatchObject({ action: 'update', via: 'inbox', changes: [{ field: 'date', from: '2026-07-15', to: '2026-08-01' }] });
  });
  it('추출에 실패한 항목도 사람이 값을 채워 승인할 수 있고, 빈 값은 VALIDATION', async () => {
    const { call } = await prepared();
    await call(`POST ${API}/inbox/inb-feed-002/extract`);
    await expect(call(`POST ${API}/inbox/inb-feed-002/approve`, { mode: 'create', title: '', date: '' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'title:required,date:required',
    });
    const r = await call<Approved>(`POST ${API}/inbox/inb-feed-002/approve`, { mode: 'create', title: 'Manual Title 01', date: '2026-06-01' });
    expect(r.card).toMatchObject({ title: 'Manual Title 01', stage: 'launched' });
    await expect(call(`POST ${API}/inbox/inb-feed-004/approve`, { mode: 'create', title: 'X', date: '2026-07-01' })).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });
  it('같은 날짜로 기존 카드 갱신을 승인하면 이력·수정 시각을 남기지 않는다', async () => {
    const { call } = await prepared();
    const card = await call<Card>(`POST ${API}/cards`, VALID_INPUT);
    await call(`POST ${API}/inbox/inb-feed-001/extract`);
    const r = await call<Approved>(`POST ${API}/inbox/inb-feed-001/approve`, { mode: 'update', cardId: card.id, date: VALID_INPUT.date });
    expect(r.item).toMatchObject({ status: 'approved', cardId: card.id });
    expect(r.card.updatedAt).toBe(card.updatedAt);
    expect((await call<HistoryEntry[]>(`GET ${API}/cards/${card.id}/history`)).map((h) => h.action)).toEqual(['create']);
  });
  it('알 수 없는 mode 는 VALIDATION', async () => {
    const { call } = await prepared();
    await call(`POST ${API}/inbox/inb-feed-001/extract`);
    await expect(call(`POST ${API}/inbox/inb-feed-001/approve`, { mode: 'updte', title: 'X', date: '2026-07-01' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'mode:invalid-mode',
    });
  });
  it('반려', async () => {
    const { call } = await prepared();
    expect(await call<InboxItem>(`POST ${API}/inbox/inb-feed-004/reject`)).toMatchObject({ status: 'rejected' });
    await expect(call(`POST ${API}/inbox/inb-feed-004/reject`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    const inbox = await call<InboxData>(`GET ${API}/inbox`);
    expect(inbox.items[inbox.items.length - 1].id).toBe('inb-feed-004');
  });
});

type Call = ReturnType<typeof setup>['call'];
const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { code?: string }) => e.code ?? String(e),
  );

/** 오류 시나리오에서도 실행 번호·시도를 늘려 가며 피드를 모두 가져온다. */
async function syncAll(call: Call): Promise<void> {
  for (let run = 1; run <= 40; run++) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const r = await call<SyncResult>(`POST ${API}/sync`, { runIndex: run, attempt }).catch(() => null);
      if (!r) continue;
      if (r.remaining === 0) return;
      break;
    }
  }
  throw new Error('피드를 모두 가져오지 못했다');
}

describe('중복 방지 (오류 시나리오 seed 42: 원본·중복 사본)', () => {
  async function copyPair() {
    const ctx = setup('error');
    await codeOf(ctx.call(`GET ${API}/board`));
    const board = await ctx.call<BoardData>(`GET ${API}/board`);
    const onBoard = new Set(board.cards.map((c) => normalizeTitle(c.title)));
    await syncAll(ctx.call);
    const { items } = await ctx.call<InboxData>(`GET ${API}/inbox`);
    // 보드에 없는(보류된) 콘텐츠의 사본을 고른다 → 카드 중복이 아니라 수신함 안의 중복만 남는다.
    const copy = items.find((i) => {
      const r = extractSchedule(i.text);
      return i.feedId.endsWith('-copy') && r.ok && !onBoard.has(normalizeTitle(r.title));
    });
    if (!copy) throw new Error('seed 42 오류 시나리오에는 보류된 콘텐츠의 중복 사본이 있어야 한다');
    const original = items.find((i) => i.feedId === copy.feedId.replace(/-copy$/, ''))!;
    return { ...ctx, original, copy };
  }

  it('추출 때 다른 수신함 항목과 같은 제목이면 수신함 중복 후보로 표시한다', async () => {
    const { call, original, copy } = await copyPair();
    const a = await call<InboxItem>(`POST ${API}/inbox/${original.id}/extract`);
    expect(a.inboxDuplicates).toEqual([]);
    const b = await call<InboxItem>(`POST ${API}/inbox/${copy.id}/extract`);
    if (!b.extraction?.ok) throw new Error('사본 추출은 성공해야 한다');
    expect(b.duplicates).toEqual([]);
    expect(b.inboxDuplicates).toEqual([{ itemId: original.id, title: b.extraction.title, date: b.extraction.date, status: 'extracted' }]);
    // 조회 때 다시 계산하므로 먼저 추출한 원본에도 사본이 보인다.
    const { items } = await call<InboxData>(`GET ${API}/inbox`);
    expect(items.find((i) => i.id === original.id)?.inboxDuplicates.map((d) => d.itemId)).toEqual([copy.id]);
  });

  it('원본을 새 카드로 승인한 뒤 사본을 확인 없이 새 카드로 승인하면 DUPLICATE, 확인하면 등록된다', async () => {
    const { call, original, copy } = await copyPair();
    await call(`POST ${API}/inbox/${original.id}/extract`);
    const ex = (await call<InboxItem>(`POST ${API}/inbox/${copy.id}/extract`)).extraction;
    if (!ex?.ok) throw new Error('사본 추출은 성공해야 한다');
    const body = { mode: 'create', title: ex.title, date: ex.date, partner: ex.partner ?? '' };
    const first = await call<Approved>(`POST ${API}/inbox/${original.id}/approve`, body);
    // 조회 때 현재 카드와 다시 비교해 사본에 중복 후보 카드가 보인다.
    const { items } = await call<InboxData>(`GET ${API}/inbox`);
    expect(items.find((i) => i.id === copy.id)?.duplicates).toEqual([
      { cardId: first.card.id, title: ex.title, date: ex.date, reason: 'same-title' },
    ]);
    await expect(call(`POST ${API}/inbox/${copy.id}/approve`, body)).rejects.toMatchObject({ code: 'DUPLICATE', message: first.card.id });
    const board = await call<BoardData>(`GET ${API}/board`);
    expect(board.cards.filter((c) => c.title === ex.title)).toHaveLength(1);
    const forced = await call<Approved>(`POST ${API}/inbox/${copy.id}/approve`, { ...body, confirmDuplicate: true });
    expect(forced.item.status).toBe('approved');
    expect((await call<BoardData>(`GET ${API}/board`)).cards.filter((c) => c.title === ex.title)).toHaveLength(2);
  });

  it('승인 직전 중복 검사는 제목을 고쳐 입력해도 같은 파트너·날짜 카드를 잡는다', async () => {
    const { call } = await prepared();
    await call(`POST ${API}/cards`, { ...VALID_INPUT, title: 'Existing 01' });
    await call(`POST ${API}/inbox/inb-feed-001/extract`);
    await expect(
      call(`POST ${API}/inbox/inb-feed-001/approve`, { mode: 'create', title: 'Renamed 01', date: VALID_INPUT.date, partner: VALID_INPUT.partner }),
    ).rejects.toMatchObject({ code: 'DUPLICATE' });
  });
});

describe('AI 시뮬레이션 응답 검증', () => {
  it('모양이 틀린 응답은 invalid-output 실패로 기록한다', async () => {
    const broken: LLMProvider = {
      name: 'broken',
      complete: async () => ({ output: '{}', data: { ok: true, title: 42 }, provider: 'broken', simulated: true, latencyMs: 0 }),
    };
    const ctx = setup('empty', 42, broken);
    await ctx.call(`POST ${API}/feed`);
    await ctx.call(`POST ${API}/sync`, { runIndex: 1, attempt: 1 });
    const item = await ctx.call<InboxItem>(`POST ${API}/inbox/inb-feed-001/extract`);
    expect(item).toMatchObject({ status: 'failed', extraction: { ok: false, reason: 'invalid-output' }, duplicates: [], inboxDuplicates: [] });
  });
});

describe('동시 요청', () => {
  it('추출(잠금을 풀고 AI 대기) 중에 반려되면 추출은 INVALID_STATE, 반려가 남는다', async () => {
    const { call } = await prepared();
    const [extract, reject] = await Promise.all([
      codeOf(call(`POST ${API}/inbox/inb-feed-001/extract`)),
      codeOf(call(`POST ${API}/inbox/inb-feed-001/reject`)),
    ]);
    expect([extract, reject]).toEqual(['INVALID_STATE', 'ok']);
    const { items } = await call<InboxData>(`GET ${API}/inbox`);
    expect(items.find((i) => i.id === 'inb-feed-001')).toMatchObject({ status: 'rejected' });
    expect(items.find((i) => i.id === 'inb-feed-001')?.extraction).toBeUndefined();
  });
  it('같은 저장소의 동시 변경은 한 줄로 처리되어 유실이 없다', async () => {
    const { call } = setup('empty');
    const created = await Promise.all(
      Array.from({ length: 6 }, (_, i) => call<Card>(`POST ${API}/cards`, { ...VALID_INPUT, title: `Sample Card ${i + 10}` })),
    );
    expect(created.map((c) => c.id).sort()).toEqual(['card-001', 'card-002', 'card-003', 'card-004', 'card-005', 'card-006']);
    await Promise.all(created.map((c) => call(`PATCH ${API}/cards/${c.id}/stage`, { stage: 'live' })));
    const board = await call<BoardData>(`GET ${API}/board`);
    expect(board.cards).toHaveLength(6);
    expect(board.cards.every((c) => c.stage === 'live')).toBe(true);
    const histories = await Promise.all(created.map((c) => call<HistoryEntry[]>(`GET ${API}/cards/${c.id}/history`)));
    expect(histories.map((h) => h.map((x) => x.action))).toEqual(Array.from({ length: 6 }, () => ['stage', 'create']));
  });
});
