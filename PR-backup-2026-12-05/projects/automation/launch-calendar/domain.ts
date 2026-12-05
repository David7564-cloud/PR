import type { CsvColumn } from '@shared/demo-kit/csv';
import type { Scenario } from '@synthetic/scenarios';
import { daysBetween, STAGES, type Stage } from '@synthetic/world';

export const LC_ID = 'launch-calendar';
export const API = '/api/launch-calendar';
export const SYNC_HISTORY_KEY = 'sync-history';
/** 이보다 낮은 추출 신뢰도는 화면에서 경고한다(임의 기준값). */
export const LOW_CONFIDENCE = 0.7;
export const DUE_WINDOW_DAYS = 14;
/** 공개 전 단계. 마감 임박·지연 계산 대상. */
export const PRE_LAUNCH: readonly Stage[] = ['discovery', 'contract', 'preregister'];
export const LIMITS = { title: 80, partner: 60, contentType: 30, owner: 40, note: 500 } as const;

export const pad3 = (n: number): string => String(n).padStart(3, '0');

// ── 카드
export interface Card {
  id: string;
  title: string;
  partner: string;
  contentType: string;
  stage: Stage;
  /** 공개(예정)일 YYYY-MM-DD */
  date: string;
  owner: string;
  note: string;
  source: 'seed' | 'manual' | 'inbox';
  updatedAt: string;
}
export type CardInput = Pick<Card, 'title' | 'partner' | 'contentType' | 'stage' | 'date' | 'owner' | 'note'>;
export type CardField = keyof CardInput;
export const CARD_FIELDS: readonly CardField[] = ['title', 'partner', 'contentType', 'stage', 'date', 'owner', 'note'];
export type FieldError = 'required' | 'too-long' | 'invalid-date' | 'invalid-stage' | 'invalid-mode';
export type FieldErrors<K extends string> = Partial<Record<K, FieldError>>;
export type Validated<V, K extends string> = { ok: true; value: V } | { ok: false; errors: FieldErrors<K> };

export interface Change { field: CardField; from: string; to: string }
export type HistoryAction = 'create' | 'update' | 'stage' | 'delete';
export interface HistoryEntry { id: string; cardId: string; at: string; action: HistoryAction; changes: Change[]; via: 'manual' | 'inbox' }

// ── 추출 (규칙은 extract.ts)
/** invalid-output = AI 시뮬레이션 응답의 모양이 예상과 다름(응답 검증 실패). */
export type ExtractFailure = 'no-title' | 'no-date' | 'invalid-date' | 'invalid-output';
export type ExtractSignal = 'title' | 'multiple-titles' | 'partner' | 'date' | 'multiple-dates' | 'schedule-phrase';
export type ExtractResult =
  | { ok: true; title: string; date: string; partner: string | null; confidence: number; signals: ExtractSignal[] }
  | { ok: false; reason: ExtractFailure; confidence: 0; signals: ExtractSignal[] };

// ── 피드·수신함
export interface FeedItem { id: string; date: string; source: 'news' | 'meeting'; text: string }
export type InboxStatus = 'new' | 'extracted' | 'failed' | 'approved' | 'rejected';
export interface DuplicateHit { cardId: string; title: string; date: string; reason: 'same-title' | 'same-partner-date' }
/** 같은 콘텐츠 이름으로 추출된 다른 수신함 항목(반려 제외). */
export interface InboxDuplicateHit { itemId: string; title: string; date: string; status: InboxStatus }
export interface InboxItem {
  id: string;
  feedId: string;
  date: string;
  source: FeedItem['source'];
  text: string;
  status: InboxStatus;
  extraction?: ExtractResult;
  /** 기존 카드 중복 후보. 추출 때 계산하고, 추출됨 상태면 조회 때 현재 카드로 다시 계산한다. */
  duplicates: DuplicateHit[];
  /** 다른 수신함 항목 중복 후보. 추출 때 계산하고, 추출됨 상태면 조회 때 다시 계산한다. */
  inboxDuplicates: InboxDuplicateHit[];
  cardId?: string;
}

// ── 저장 상태와 API 응답
export interface LcState {
  seed: number;
  scenario: Scenario;
  /** 데모의 "오늘" = 합성 세계 endDate */
  today: string;
  cards: Card[];
  history: HistoryEntry[];
  feed: FeedItem[];
  inbox: InboxItem[];
  seq: { card: number; history: number; added: number };
  managers: string[];
  partners: string[];
  firstLoadFailed: boolean;
}
export interface BoardData { cards: Card[]; today: string; managers: string[]; partners: string[] }
export interface InboxData { items: InboxItem[]; pendingFeed: number }
export interface SyncResult { imported: number; remaining: number }
export interface ApprovalInput { mode: 'create' | 'update'; cardId: string; title: string; date: string; partner: string }
export type ApprovalField = 'mode' | 'cardId' | 'title' | 'date' | 'partner';
export interface DueItem { card: Card; days: number }

// ── 검증
export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

const asRecord = (raw: unknown): Record<string, unknown> => (typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {});
const trimmed = (o: Record<string, unknown>, k: string): string => (typeof o[k] === 'string' ? (o[k] as string).trim() : '');

export function validateCardInput(raw: unknown): Validated<CardInput, CardField> {
  const o = asRecord(raw);
  const value: CardInput = {
    title: trimmed(o, 'title'),
    partner: trimmed(o, 'partner'),
    contentType: trimmed(o, 'contentType'),
    stage: trimmed(o, 'stage') as Stage,
    date: trimmed(o, 'date'),
    owner: trimmed(o, 'owner'),
    note: trimmed(o, 'note'),
  };
  const errors: FieldErrors<CardField> = {};
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    if (value[k].length > LIMITS[k]) errors[k] = 'too-long';
  }
  if (!value.title) errors.title = 'required';
  if (!value.date) errors.date = 'required';
  else if (!isIsoDate(value.date)) errors.date = 'invalid-date';
  if (!(STAGES as readonly string[]).includes(value.stage)) errors.stage = 'invalid-stage';
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}

export function validateApproval(raw: unknown): Validated<ApprovalInput, ApprovalField> {
  const o = asRecord(raw);
  const value: ApprovalInput = {
    mode: o.mode === 'update' ? 'update' : 'create',
    cardId: trimmed(o, 'cardId'),
    title: trimmed(o, 'title'),
    date: trimmed(o, 'date'),
    partner: trimmed(o, 'partner'),
  };
  const errors: FieldErrors<ApprovalField> = {};
  if (o.mode !== 'create' && o.mode !== 'update') return { ok: false, errors: { mode: 'invalid-mode' } };
  if (value.mode === 'update' && !value.cardId) errors.cardId = 'required';
  if (value.mode === 'create') {
    if (!value.title) errors.title = 'required';
    else if (value.title.length > LIMITS.title) errors.title = 'too-long';
  }
  if (value.partner.length > LIMITS.partner) errors.partner = 'too-long';
  if (!value.date) errors.date = 'required';
  else if (!isIsoDate(value.date)) errors.date = 'invalid-date';
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}

export function toInput(c: Card): CardInput {
  return { title: c.title, partner: c.partner, contentType: c.contentType, stage: c.stage, date: c.date, owner: c.owner, note: c.note };
}

/** 바뀐 필드 목록. before 가 null(생성)이면 비어 있지 않은 필드만. */
export function diffCards(before: CardInput | null, after: CardInput): Change[] {
  return CARD_FIELDS.filter((f) => (before ? before[f] : '') !== after[f]).map((f) => ({ field: f, from: before ? before[f] : '', to: after[f] }));
}

// ── 중복 검사
export function normalizeTitle(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function findDuplicates(c: { title: string; date: string; partner: string | null }, cards: readonly Card[]): DuplicateHit[] {
  const title = normalizeTitle(c.title);
  const hits: DuplicateHit[] = [];
  for (const card of cards) {
    if (normalizeTitle(card.title) === title) hits.push({ cardId: card.id, title: card.title, date: card.date, reason: 'same-title' });
    else if (c.partner && card.partner === c.partner && card.date === c.date) {
      hits.push({ cardId: card.id, title: card.title, date: card.date, reason: 'same-partner-date' });
    }
  }
  return hits;
}

/** 같은 콘텐츠 이름(정규화)으로 추출에 성공한 다른 수신함 항목. 반려된 항목은 제외. */
export function findInboxDuplicates(item: InboxItem, items: readonly InboxItem[]): InboxDuplicateHit[] {
  if (!item.extraction?.ok) return [];
  const title = normalizeTitle(item.extraction.title);
  const hits: InboxDuplicateHit[] = [];
  for (const other of items) {
    if (other.id === item.id || other.status === 'rejected' || !other.extraction?.ok) continue;
    if (normalizeTitle(other.extraction.title) === title) {
      hits.push({ itemId: other.id, title: other.extraction.title, date: other.extraction.date, status: other.status });
    }
  }
  return hits;
}

// ── 일정 규칙
export function stageForDate(date: string, today: string): Stage {
  return date > today ? 'preregister' : 'launched';
}

export function byDateThenId(a: { date: string; id: string }, b: { date: string; id: string }): number {
  return a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
}

/** 공개 전 단계 카드 중 windowDays 안에 공개일이 있거나 이미 지난 것(days < 0 = 지연). */
export function dueItems(cards: readonly Card[], today: string, windowDays: number = DUE_WINDOW_DAYS): DueItem[] {
  return cards
    .filter((c) => PRE_LAUNCH.includes(c.stage) && isIsoDate(c.date))
    .map((c) => ({ card: c, days: daysBetween(today, c.date) }))
    .filter((d) => d.days <= windowDays)
    .sort((a, b) => a.days - b.days || a.card.id.localeCompare(b.card.id));
}

export function cardsByStage(cards: readonly Card[]): Record<Stage, Card[]> {
  const out = Object.fromEntries(STAGES.map((s) => [s, [] as Card[]])) as Record<Stage, Card[]>;
  for (const c of [...cards].sort(byDateThenId)) out[c.stage].push(c);
  return out;
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** 일요일 시작 주 단위 격자. 달 밖의 칸은 null. */
export function monthGrid(ym: string): (string | null)[][] {
  const [y, m] = ym.split('-').map(Number);
  const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: firstWeekday }, () => null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${ym}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function cardsOnDate(cards: readonly Card[], ym: string): Map<string, Card[]> {
  const out = new Map<string, Card[]>();
  for (const c of [...cards].sort(byDateThenId)) {
    if (!c.date.startsWith(`${ym}-`)) continue;
    out.set(c.date, [...(out.get(c.date) ?? []), c]);
  }
  return out;
}

// ── 오류 시나리오 규칙
/** 오류 시나리오: 모든 실행의 1차 시도 실패, 3번째 실행마다 모든 시도 실패. */
export function syncShouldFail(scenario: Scenario, runIndex: number, attempt: number): boolean {
  return scenario === 'error' && (attempt === 1 || runIndex % 3 === 0);
}

// ── CSV
export const CARD_CSV_COLUMNS: CsvColumn<Card>[] = [
  { header: 'id', value: (c) => c.id },
  { header: 'title', value: (c) => c.title },
  { header: 'partner', value: (c) => c.partner },
  { header: 'content_type', value: (c) => c.contentType },
  { header: 'stage', value: (c) => c.stage },
  { header: 'date', value: (c) => c.date },
  { header: 'owner', value: (c) => c.owner },
  { header: 'note', value: (c) => c.note },
  { header: 'source', value: (c) => c.source },
  { header: 'updated_at', value: (c) => c.updatedAt },
];
