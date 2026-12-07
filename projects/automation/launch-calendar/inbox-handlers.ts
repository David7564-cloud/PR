import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok } from '@shared/mock-api/types';
import {
  API, byDateThenId, diffCard, FEED_SOURCES, JOB_DEFS, pad3, validateApproval,
  type Card, type FeedSource, type InboxItem, type InboxStatus, type JobChange, type JobDef, type LcState,
} from './domain';
import { EXTRACT_TASK, parseExtractResult } from './extract';
import { makeExtraFeedItem } from './generator';
import { jobsData, runJob } from './jobs';
import { cardFromCandidate, findMatch, mergeCandidate, takenKeys, type Candidate } from './merge';
import { lanesOf } from './rules';
import { findCard, mutateState, pushHistory, readState, validationError, worldFor, type HandlerEnv } from './state';

/** 원천 잡 한 번에 가져오는 최대 소식 수(이 데모에서 정한 값). */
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

/** 아직 수신함에 들어오지 않은 원천별 소식 수. */
function pendingBySource(s: LcState): Record<FeedSource, number> {
  const taken = new Set(s.inbox.map((i) => i.feedId));
  const out = Object.fromEntries(FEED_SOURCES.map((src) => [src, 0])) as Record<FeedSource, number>;
  for (const f of s.feed) if (!taken.has(f.id)) out[f.source] += 1;
  return out;
}

/** 추출 결과를 병합 후보로. 사람이 고치기 전의 기본값이다. */
function candidateOf(item: InboxItem): Candidate | null {
  const ex = item.extraction;
  if (!ex?.ok) return null;
  return {
    kind: ex.kind, title: ex.title, partner: ex.partner ?? '', date: ex.date, productId: ex.productId ?? '', link: ex.link ?? '',
    source: item.source, feedDate: item.date,
  };
}

/** 추출됨(승인 대기) 항목은 조회 때마다 현재 카드로 일치를 다시 계산한다(그 사이 카드가 바뀔 수 있음). 저장하지 않는다. */
function withMatch(item: InboxItem, s: LcState): InboxItem {
  if (item.status !== 'extracted') return item;
  const c = candidateOf(item);
  return { ...item, match: c ? findMatch(c, s.cards) : null };
}

/** 처리할 항목(새·추출됨·실패)이 먼저, 그 안에서 최신 날짜 먼저. */
function sortInbox(items: readonly InboxItem[]): InboxItem[] {
  return [...items].sort(
    (a, b) => Number(OPEN.includes(b.status)) - Number(OPEN.includes(a.status)) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );
}

/**
 * 새 카드로 만들 후보에서 다른 카드(종류 무관)가 이미 쓰는 상품 ID·링크를 비운다(카드마다 달라야 하는 키).
 * 현재 API 경로로는 닿지 않는 방어 코드다(키가 같으면 findMatch 가 먼저 일치시킨다).
 */
export function withoutTakenKeys(c: Candidate, cards: readonly Card[]): Candidate {
  const taken = takenKeys(c, cards);
  return { ...c, productId: taken.includes('productId') ? '' : c.productId, link: taken.includes('link') ? '' : c.link };
}

/** 원천 하나의 새 소식을 오래된 것부터 최대 SYNC_BATCH 건 수신함에 넣고 넣은 수를 돌려준다. */
export function importFeed(s: LcState, source: FeedSource): number {
  const taken = new Set(s.inbox.map((i) => i.feedId));
  const fresh = s.feed.filter((f) => f.source === source && !taken.has(f.id)).sort(byDateThenId).slice(0, SYNC_BATCH);
  for (const f of fresh) s.inbox.push({ id: `inb-${f.id}`, feedId: f.id, date: f.date, source: f.source, text: f.text, status: 'new', match: null });
  return fresh.length;
}

/** 잡이 성공했을 때 하는 일. 원천 잡은 소식 가져오기, 병합 점검은 일치 후보 수, 할 일 요약은 할 일이 있는 카드 수. */
export function performJob(def: JobDef): (s: LcState) => JobChange {
  return (s) => {
    if (def.source) return { kind: 'imported', count: importFeed(s, def.source) };
    // 승인·반려한 항목도 match 를 남기므로, 아직 처리하지 않은 추출됨 항목만 센다.
    if (def.id === 'merge-check') {
      return { kind: 'matched', count: s.inbox.filter((i) => i.status === 'extracted' && withMatch(i, s).match !== null).length };
    }
    return { kind: 'todo', count: s.cards.filter((c) => lanesOf(c, s.today).length > 0).length };
  };
}

export function registerInboxHandlers(api: MockApi, env: HandlerEnv): void {
  const stamp = () => env.now().toISOString();

  api.register(`GET ${API}/inbox`, (_req, ctx) =>
    readState(ctx, (s) => ok({ items: sortInbox(s.inbox.map((i) => withMatch(i, s))), pending: pendingBySource(s) })),
  );

  api.register(`POST ${API}/feed`, (_req, ctx) =>
    mutateState(ctx, (s) => {
      s.seq.added += 1;
      const item = makeExtraFeedItem(worldFor(ctx.seed, ctx.scenario), s.seq.added, s.today);
      s.feed.push(item);
      return ok(item);
    }),
  );

  // LLM 지연 동안 저장소를 잠그지 않도록 읽기 → 추출 → 쓰기 세 단계로 나눈다.
  api.register(`POST ${API}/inbox/:id/extract`, async (req, ctx) => {
    const text = await readState(ctx, (s) => {
      const item = findItem(s, req.params.id);
      requireStatus(item, ['new', 'failed']);
      return item.text;
    });
    const res = await env.llm.complete({ task: EXTRACT_TASK, input: text });
    // 응답 모양을 검증한다. 틀리면 invalid-output 실패로 기록해 사람이 직접 채우게 한다.
    const extraction = parseExtractResult(res.data);
    return mutateState(ctx, (s) => {
      const item = findItem(s, req.params.id);
      requireStatus(item, ['new', 'failed']);
      item.extraction = extraction;
      item.status = extraction.ok ? 'extracted' : 'failed';
      item.match = withMatch(item, s).match;
      return ok(item);
    });
  });

  // 승인: 사람이 확인한 값으로 기존 카드를 찾는다(링크 → 상품 ID → 이름·별칭). 찾으면 빈칸만 채우고, 없으면 새 카드.
  api.register(`POST ${API}/inbox/:id/approve`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const item = findItem(s, req.params.id);
      requireStatus(item, ['extracted', 'failed']);
      const v = validateApproval(req.body);
      if (!v.ok) throw validationError(v.errors);
      const candidate: Candidate = { ...v.value, source: item.source, feedDate: item.date };
      const countryOf = (partner: string) => s.partners.find((p) => p.name === partner)?.country ?? '';
      const match = findMatch(candidate, s.cards);
      const at = stamp();
      let card: Card;
      if (match) {
        const cur = findCard(s, match.cardId);
        const { card: next, filled } = mergeCandidate(cur, candidate, s.cards);
        const merged: string[] = [...filled];
        // 빈 국가를 파트너 국가로 채우면 채운 빈칸 목록에도 넣는다(표시와 실제가 어긋나지 않게).
        if (!next.country) {
          const country = countryOf(next.partner);
          if (country) {
            next.country = country;
            merged.push('country');
          }
        }
        const changes = diffCard(cur, next);
        card = cur;
        if (changes.length > 0) {
          card = { ...next, updatedAt: at };
          s.cards = s.cards.map((c) => (c.id === cur.id ? card : c));
          pushHistory(s, card, 'merge', changes, '', at);
        }
        item.merged = merged;
      } else {
        s.seq.card += 1;
        // 현재 API 경로로는 닿지 않는 방어 코드(키가 같으면 findMatch 가 먼저 일치시킨다).
        const safe = withoutTakenKeys(candidate, s.cards);
        card = cardFromCandidate(safe, `card-${pad3(s.seq.card)}`, s.today, at, countryOf(safe.partner));
        s.cards.push(card);
        pushHistory(s, card, 'create', diffCard(null, card), '', at);
      }
      item.status = 'approved';
      item.cardId = card.id;
      item.match = match;
      return ok({ item, card, merged: match !== null });
    }),
  );

  api.register(`POST ${API}/inbox/:id/reject`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const item = findItem(s, req.params.id);
      requireStatus(item, OPEN);
      item.status = 'rejected';
      return ok(item);
    }),
  );

  api.register(`GET ${API}/jobs`, (_req, ctx) => readState(ctx, (s) => ok(jobsData(s))));

  // 수동 실행: 가상 시계를 1분 나아가게 하고 최대 3번 시도한다. 실패도 기록으로 남는다(오류로 돌려주지 않는다).
  api.register(`POST ${API}/jobs/:id/run`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const def = JOB_DEFS.find((d) => d.id === req.params.id);
      if (!def) throw new MockApiError('NOT_FOUND', `잡 없음: ${req.params.id}`);
      const run = runJob(s, def, performJob(def));
      return ok({ run, jobs: jobsData(s) });
    }),
  );
}
