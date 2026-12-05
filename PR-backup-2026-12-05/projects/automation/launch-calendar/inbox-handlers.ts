import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok } from '@shared/mock-api/types';
import {
  API, byDateThenId, diffCards, findDuplicates, findInboxDuplicates, pad3, stageForDate, syncShouldFail, toInput, validateApproval,
  type Card, type CardInput, type InboxItem, type InboxStatus, type LcState,
} from './domain';
import { EXTRACT_TASK, parseExtractResult } from './extract';
import { makeExtraFeedItem } from './generator';
import { findCard, mutateState, pushHistory, readState, validationError, worldFor, type HandlerEnv } from './state';

/** 동기화 1회에 가져오는 최대 소식 수(임의값). */
export const SYNC_BATCH = 5;
const OPEN: readonly InboxStatus[] = ['new', 'extracted', 'failed'];

function findItem(s: LcState, id: string): InboxItem {
  const item = s.inbox.find((i) => i.id === id);
  if (!item) throw new MockApiError('NOT_FOUND', `수신함 항목 없음: ${id}`);
  return item;
}

function requireStatus(item: InboxItem, allowed: readonly InboxStatus[]): void {
  if (!allowed.includes(item.status)) throw new MockApiError('INVALID_STATE', `처리할 수 없는 상태: ${item.status}`);
}

function pendingFeed(s: LcState): number {
  const taken = new Set(s.inbox.map((i) => i.feedId));
  return s.feed.filter((f) => !taken.has(f.id)).length;
}

/** 기존 카드·다른 수신함 항목과의 중복 후보를 현재 상태로 다시 계산한다. */
function withHints(item: InboxItem, s: LcState): InboxItem {
  const ex = item.extraction;
  return {
    ...item,
    duplicates: ex?.ok ? findDuplicates({ title: ex.title, date: ex.date, partner: ex.partner }, s.cards) : [],
    inboxDuplicates: findInboxDuplicates(item, s.inbox),
  };
}

/** 처리할 항목(새·추출됨·실패)이 먼저, 그 안에서 최신 날짜 먼저. */
function sortInbox(items: readonly InboxItem[]): InboxItem[] {
  return [...items].sort(
    (a, b) => Number(OPEN.includes(b.status)) - Number(OPEN.includes(a.status)) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );
}

export function registerInboxHandlers(api: MockApi, env: HandlerEnv): void {
  const stamp = () => env.now().toISOString();

  // 추출됨(승인 대기) 항목은 조회 때마다 중복 후보를 다시 계산한다(그 사이 카드가 생기거나 다른 항목이 추출될 수 있음). 저장하지 않는다.
  api.register(`GET ${API}/inbox`, (_req, ctx) =>
    readState(ctx, env, (s) =>
      ok({ items: sortInbox(s.inbox.map((i) => (i.status === 'extracted' ? withHints(i, s) : i))), pendingFeed: pendingFeed(s) }),
    ),
  );

  api.register(`POST ${API}/sync`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const body = (req.body ?? {}) as { runIndex?: unknown; attempt?: unknown };
      const { runIndex, attempt } = body;
      const valid = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1;
      if (!valid(runIndex) || !valid(attempt)) {
        throw new MockApiError('VALIDATION', 'runIndex:required,attempt:required');
      }
      if (syncShouldFail(ctx.scenario, runIndex, attempt)) throw new MockApiError('SIMULATED_TIMEOUT', '오류 시나리오: 수집 시간 초과');
      const taken = new Set(s.inbox.map((i) => i.feedId));
      const fresh = s.feed.filter((f) => !taken.has(f.id)).sort(byDateThenId).slice(0, SYNC_BATCH);
      for (const f of fresh) {
        s.inbox.push({ id: `inb-${f.id}`, feedId: f.id, date: f.date, source: f.source, text: f.text, status: 'new', duplicates: [], inboxDuplicates: [] });
      }
      return ok({ imported: fresh.length, remaining: pendingFeed(s) });
    }),
  );

  api.register(`POST ${API}/feed`, (_req, ctx) =>
    mutateState(ctx, env, (s) => {
      s.seq.added += 1;
      const item = makeExtraFeedItem(worldFor(ctx.seed, ctx.scenario), s.seq.added, s.today);
      s.feed.push(item);
      return ok(item);
    }),
  );

  // LLM 지연 동안 저장소를 잠그지 않도록 읽기 → 추출 → 쓰기 세 단계로 나눈다.
  api.register(`POST ${API}/inbox/:id/extract`, async (req, ctx) => {
    const text = await readState(ctx, env, (s) => {
      const item = findItem(s, req.params.id);
      requireStatus(item, ['new', 'failed']);
      return item.text;
    });
    const res = await env.llm.complete({ task: EXTRACT_TASK, input: text });
    // 응답 모양을 검증한다. 틀리면 invalid-output 실패로 기록해 사람이 직접 채우게 한다.
    const extraction = parseExtractResult(res.data);
    return mutateState(ctx, env, (s) => {
      const item = findItem(s, req.params.id);
      requireStatus(item, ['new', 'failed']);
      item.extraction = extraction;
      item.status = extraction.ok ? 'extracted' : 'failed';
      const hinted = withHints(item, s);
      item.duplicates = hinted.duplicates;
      item.inboxDuplicates = hinted.inboxDuplicates;
      return ok(item);
    });
  });

  api.register(`POST ${API}/inbox/:id/approve`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const item = findItem(s, req.params.id);
      requireStatus(item, ['extracted', 'failed']);
      const v = validateApproval(req.body);
      if (!v.ok) throw validationError(v.errors);
      const at = stamp();
      let card: Card;
      if (v.value.mode === 'update') {
        // 단계는 그대로 둔다(일정만 갱신). 날짜가 같으면 이력·수정 시각을 남기지 않는다.
        card = findCard(s, v.value.cardId);
        if (card.date !== v.value.date) {
          const next: CardInput = { ...toInput(card), date: v.value.date };
          pushHistory(s, card.id, 'update', diffCards(toInput(card), next), 'inbox', at);
          card.date = v.value.date;
          card.updatedAt = at;
        }
      } else {
        // 승인 직전에 현재 카드로 다시 중복을 검사한다. 사람이 확인(confirmDuplicate)해야만 그래도 등록한다.
        const confirmed = (req.body as { confirmDuplicate?: unknown } | null | undefined)?.confirmDuplicate === true;
        const hits = findDuplicates({ title: v.value.title, date: v.value.date, partner: v.value.partner || null }, s.cards);
        if (hits.length > 0 && !confirmed) throw new MockApiError('DUPLICATE', hits.map((h) => h.cardId).join(','));
        const input: CardInput = {
          title: v.value.title,
          partner: v.value.partner,
          contentType: '',
          stage: stageForDate(v.value.date, s.today),
          date: v.value.date,
          owner: '',
          note: '',
        };
        s.seq.card += 1;
        card = { id: `card-${pad3(s.seq.card)}`, ...input, source: 'inbox', updatedAt: at };
        s.cards.push(card);
        pushHistory(s, card.id, 'create', diffCards(null, input), 'inbox', at);
      }
      item.status = 'approved';
      item.cardId = card.id;
      return ok({ item, card });
    }),
  );

  api.register(`POST ${API}/inbox/:id/reject`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const item = findItem(s, req.params.id);
      requireStatus(item, OPEN);
      item.status = 'rejected';
      return ok(item);
    }),
  );
}
