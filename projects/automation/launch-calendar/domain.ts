import { GENRES, REGIONS } from '@synthetic/names';
import type { Scenario } from '@synthetic/scenarios';
import {
  AGE_RATINGS, CARD_SOURCES, COLLABS, FEED_SOURCES, GRADES, KINDS, SUPPORTS,
  type AgeRating, type CardSource, type Collab, type FeedSource, type Grade, type Kind, type Support,
} from '@synthetic/launch-world';

export { AGE_RATINGS, CARD_SOURCES, COLLABS, FEED_SOURCES, GRADES, KINDS, SUPPORTS };
export type { AgeRating, CardSource, Collab, FeedSource, Grade, Kind, Support };

export const LC_ID = 'launch-calendar';
export const API = '/api/launch-calendar';
export const STATE_KEY = 'state';
/** 저장 상태 형식 번호. 저장된 값과 다르면 새로 만든다. */
export const STATE_VERSION = 2;
/** 이보다 낮은 추출 신뢰도는 화면에서 경고한다(이 데모에서 정한 값). */
export const LOW_CONFIDENCE = 0.7;
/** 글자 수 상한(이 데모에서 정한 값). */
export const LIMITS = {
  title: 80, partner: 60, owner: 40, note: 500, alias: 80, productId: 20, link: 120, custom: 200, fieldName: 30, option: 30,
} as const;
/** 카드 하나의 별칭 수 상한(이 데모에서 정한 값). */
export const MAX_ALIASES = 5;
/** 사용자 정의 필드 수와 선택지 수의 상한(이 데모에서 정한 값). */
export const MAX_FIELDS = 8;
export const MAX_OPTIONS = 12;
/** 일괄 작업 한 번에 다루는 카드 수 상한(이 데모에서 정한 값). */
export const MAX_BULK = 200;

export const pad3 = (n: number): string => String(n).padStart(3, '0');

// ── 카드
export interface Card {
  id: string;
  kind: Kind;
  title: string;
  aliases: string[];
  productId: string;
  link: string;
  partner: string;
  country: string;
  owner: string;
  genre: string;
  grade: Grade | '';
  ageRating: AgeRating | '';
  /** 공개 예정일 YYYY-MM-DD. 빈 값 = 날짜 미정. */
  date: string;
  /** 선공개 시작일. 빈 값 = 없음. */
  earlyDate: string;
  /** 출처(사실). 화면에서 바꾸지 않는다. */
  source: CardSource;
  /** 협업 상태(판단). */
  collab: Collab;
  /** 협업 상태가 지금 값이 된 날. */
  statusSince: string;
  /** 지원 항목(요청). SUPPORTS 순서로 저장한다. */
  supports: Support[];
  note: string;
  /** 사용자 정의 필드 값(필드 id → 값). 빈 값은 키가 없다. */
  custom: Record<string, string>;
  updatedAt: string;
}
/** 화면·API 로 바꿀 수 있는 필드. 출처·상태 시작일·수정 시각은 서버가 정한다. */
export const EDITABLE = [
  'kind', 'title', 'aliases', 'productId', 'link', 'partner', 'country', 'owner', 'genre', 'grade', 'ageRating', 'date', 'earlyDate', 'collab', 'supports', 'note',
] as const;
export type EditableField = (typeof EDITABLE)[number];
export type CardPatch = Partial<Pick<Card, EditableField | 'custom'>>;

// ── 사용자 정의 필드
export const FIELD_TYPES = ['text', 'number', 'date', 'select'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export interface FieldDef { id: string; name: string; type: FieldType; options: string[]; hidden: boolean }

// ── 검증 결과
/** after-date = 선공개 시작일이 공개 예정일보다 늦음(checkDateOrder). 화면이 전용 문구를 보인다. */
export type FieldError = 'required' | 'too-long' | 'invalid-date' | 'invalid-value' | 'too-many' | 'unknown-field' | 'duplicate' | 'after-date';
export type FieldErrors = Record<string, FieldError>;
export type Validated<V> = { ok: true; value: V } | { ok: false; errors: FieldErrors };

// ── 이력
/** field 는 EditableField 또는 `custom:<필드 id>`. */
export interface Change { field: string; from: string; to: string }
export type HistoryAction = 'create' | 'update' | 'delete' | 'merge' | 'restore';
/** by 가 빈 문자열이면 자동수집이 바꾼 것이다. */
export interface HistoryEntry { id: string; cardId: string; cardTitle: string; at: string; action: HistoryAction; changes: Change[]; by: string }
/** 변경 한 건의 앞뒤 모습. 실행 취소에 쓴다. 생성은 before 가, 삭제는 after 가 null. */
export interface Snapshot { id: string; before: Card | null; after: Card | null }
/**
 * 되돌리기 요청 한 건: 이 카드를 이 모습으로(null = 지움).
 * from 은 스냅숏의 반대편(실행 취소면 after, 다시 실행이면 before). from 과 card 가 다른 필드만 지금 카드에 되돌린다.
 */
export interface Restore { id: string; card: Card | null; from?: Card | null }

// ── 추출 (규칙은 extract.ts)
/** invalid-output = AI 시뮬레이션 응답의 모양이 예상과 다름(응답 검증 실패). */
export type ExtractFailure = 'no-title' | 'no-date' | 'invalid-date' | 'invalid-output';
export type ExtractSignal = 'title' | 'multiple-titles' | 'partner' | 'date' | 'multiple-dates' | 'schedule-phrase' | 'product-id' | 'link';
export type ExtractResult =
  | {
      ok: true;
      title: string;
      date: string;
      partner: string | null;
      productId: string | null;
      link: string | null;
      /** 문장에 종류가 드러날 때만 정한다(업데이트 표현). 없으면 null. */
      kind: Kind | null;
      confidence: number;
      signals: ExtractSignal[];
    }
  | { ok: false; reason: ExtractFailure; confidence: 0; signals: ExtractSignal[] };

// ── 피드·수신함
export interface FeedItem { id: string; date: string; source: FeedSource; text: string }
export type InboxStatus = 'new' | 'extracted' | 'failed' | 'approved' | 'rejected';
export type MatchBy = 'link' | 'product-id' | 'name';
export interface MatchHint { cardId: string; title: string; by: MatchBy }
export interface InboxItem {
  id: string;
  feedId: string;
  date: string;
  source: FeedSource;
  text: string;
  status: InboxStatus;
  extraction?: ExtractResult;
  /** 승인하면 합칠 기존 카드. 추출됨 상태면 조회 때 현재 카드로 다시 계산한다. */
  match: MatchHint | null;
  cardId?: string;
  /** 병합으로 채운 빈칸 필드. */
  merged?: string[];
}

// ── 잡(동기화 작업)
export const JOB_IDS = ['store-feed', 'news-feed', 'meeting-feed', 'merge-check', 'todo-digest'] as const;
export type JobId = (typeof JOB_IDS)[number];
export interface JobDef { id: JobId; everyHours: number; source: FeedSource | null }
/** 잡 주기(이 데모에서 정한 값). */
export const JOB_DEFS: readonly JobDef[] = [
  { id: 'store-feed', everyHours: 6, source: 'store' },
  { id: 'news-feed', everyHours: 3, source: 'news' },
  { id: 'meeting-feed', everyHours: 24, source: 'meeting' },
  { id: 'merge-check', everyHours: 12, source: null },
  { id: 'todo-digest', everyHours: 24, source: null },
];
export interface JobChange { kind: 'imported' | 'matched' | 'todo'; count: number }
export interface JobRunRecord {
  id: string;
  jobId: JobId;
  at: string;
  status: 'success' | 'failed';
  attempts: number;
  /** 실패한 마지막 시도의 오류 코드. */
  error: string | null;
  change: JobChange | null;
}
export type JobHealth = 'ok' | 'failing' | 'stalled';
export interface JobView {
  id: JobId;
  everyHours: number;
  last: JobRunRecord | null;
  nextAt: string;
  /** 가장 최근부터 이어진 실패 횟수. */
  failures: number;
  health: JobHealth;
  recent: JobRunRecord[];
}
export interface JobsData { clock: string; jobs: JobView[] }

// ── 저장 상태와 API 응답
export interface PartnerRef { name: string; country: string }
export interface LcState {
  version: number;
  seed: number;
  scenario: Scenario;
  /** 데모의 "오늘". */
  today: string;
  /** 잡의 가상 시계(ISO). 수동 실행마다 1분 나아간다. */
  clock: string;
  cards: Card[];
  history: HistoryEntry[];
  fields: FieldDef[];
  feed: FeedItem[];
  inbox: InboxItem[];
  runs: JobRunRecord[];
  seq: { card: number; history: number; added: number; run: number; field: number };
  managers: string[];
  partners: PartnerRef[];
  /** 화면에서 바꾼 값의 "바꾼 사람"(가상 담당자). */
  actor: string;
  firstLoadFailed: boolean;
}
export interface BoardData { cards: Card[]; today: string; managers: string[]; partners: PartnerRef[]; fields: FieldDef[]; actor: string }

// ── 검증
export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function normalizeTitle(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

// 기호(꾸밈 기호 포함)·문장부호·공백·구분자·보이지 않는 서식 문자.
const NAME_NOISE = /[\p{P}\p{S}\p{Z}\p{Cc}\p{Cf}\s]+/gu;
/**
 * 자동수집 병합의 이름 일치 키. 기호를 먼저 지우고(NFKC 가 ™ 같은 기호를 글자로 바꾸기 전에) NFKC 로 전각 글자·숫자를 반각으로 맞춘 뒤,
 * 소문자로 바꾸고 기호·문장부호·공백을 모두 뺀다. 목록 검색·필드 이름 중복은 normalizeTitle 을 그대로 쓴다.
 */
export function nameKey(s: string): string {
  return s.replace(NAME_NOISE, '').normalize('NFKC').toLowerCase().replace(NAME_NOISE, '');
}

const asRecord = (raw: unknown): Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

const STRING_LIMITS: Partial<Record<EditableField, number>> = {
  title: LIMITS.title, productId: LIMITS.productId, link: LIMITS.link, partner: LIMITS.partner, owner: LIMITS.owner, note: LIMITS.note,
};
const ENUMS: Partial<Record<EditableField, readonly string[]>> = {
  kind: KINDS, country: ['', ...REGIONS], genre: ['', ...GENRES], grade: ['', ...GRADES], ageRating: ['', ...AGE_RATINGS], collab: COLLABS,
};
const DATE_FIELDS: readonly EditableField[] = ['date', 'earlyDate'];
/** 상품 ID·링크 형식. 추출 응답 검증(extract.ts)과 카드 API 가 같은 형식을 쓴다. */
export const PRODUCT_ID_FORMAT = /^pid-\d{4}$/;
export const LINK_FORMAT = /^vstore\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEY_FORMATS: Partial<Record<EditableField, RegExp>> = { productId: PRODUCT_ID_FORMAT, link: LINK_FORMAT };
/**
 * edit = 화면·API 로 고치는 값(상품 ID·링크 형식까지 본다).
 * restore = 실행 취소·다시 실행으로 예전 모습을 되살리는 값(형식 규칙이 생기기 전의 값도 그대로 받는다).
 */
export type PatchMode = 'edit' | 'restore';

/** 선공개 시작일이 공개 예정일보다 늦으면 시작일 칸의 오류. 같은 날이거나 한쪽이 비면 통과. */
export function checkDateOrder(card: Pick<Card, 'date' | 'earlyDate'>): FieldErrors {
  return card.date && card.earlyDate && card.earlyDate > card.date ? { earlyDate: 'after-date' } : {};
}

/** 사용자 정의 필드 값이 형식에 맞는지. 빈 값은 따로 다룬다(지우기). */
export function customValueOk(f: FieldDef, s: string): boolean {
  if (f.type === 'number') return /^-?\d+(\.\d+)?$/.test(s);
  if (f.type === 'date') return isIsoDate(s);
  if (f.type === 'select') return f.options.includes(s);
  return true;
}

/** 사용자 정의 필드 값 묶음. 빈 문자열은 "지운다" 는 뜻으로 그대로 둔다. 오류 키는 `custom:<id>`. */
export function checkCustom(raw: unknown, fields: readonly FieldDef[]): Validated<Record<string, string>> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, errors: { custom: 'invalid-value' } };
  const value: Record<string, string> = {};
  const errors: FieldErrors = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = `custom:${id}`;
    const f = fields.find((x) => x.id === id);
    if (!f) errors[key] = 'unknown-field';
    else if (typeof v !== 'string') errors[key] = 'invalid-value';
    else {
      const s = v.trim();
      if (s === '') value[id] = '';
      else if (s.length > LIMITS.custom) errors[key] = 'too-long';
      else if (!customValueOk(f, s)) errors[key] = f.type === 'date' ? 'invalid-date' : 'invalid-value';
      else value[id] = s;
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}

function checkAliases(v: unknown): { value?: string[]; error?: FieldError } {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) return { error: 'invalid-value' };
  const out: string[] = [];
  for (const raw of v as string[]) {
    const s = raw.trim();
    if (!s) continue;
    if (s.length > LIMITS.alias) return { error: 'too-long' };
    if (!out.includes(s)) out.push(s);
  }
  return out.length > MAX_ALIASES ? { error: 'too-many' } : { value: out };
}

function checkSupports(v: unknown): { value?: Support[]; error?: FieldError } {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && (SUPPORTS as readonly string[]).includes(x))) return { error: 'invalid-value' };
  return { value: SUPPORTS.filter((s) => (v as string[]).includes(s)) };
}

/**
 * 보낸 필드만 검증한다(패치). 알 수 없는 필드는 unknown-field. 값은 앞뒤 공백을 지운다.
 * 상품 ID·링크는 빈 값(지우기) 또는 정한 형식만 받는다(restore 모드는 형식을 보지 않는다).
 * 필드 사이 규칙(날짜 순서)은 합친 카드로 checkDateOrder 에서 본다.
 */
export function validateCardPatch(raw: unknown, fields: readonly FieldDef[], mode: PatchMode = 'edit'): Validated<CardPatch> {
  const value: Record<string, unknown> = {};
  const errors: FieldErrors = {};
  for (const [k, v] of Object.entries(asRecord(raw))) {
    if (k === 'custom') {
      const c = checkCustom(v, fields);
      if (c.ok) value.custom = c.value;
      else Object.assign(errors, c.errors);
      continue;
    }
    if (!(EDITABLE as readonly string[]).includes(k)) {
      errors[k] = 'unknown-field';
      continue;
    }
    const key = k as EditableField;
    if (key === 'aliases' || key === 'supports') {
      const r = key === 'aliases' ? checkAliases(v) : checkSupports(v);
      if (r.error) errors[key] = r.error;
      else value[key] = r.value;
      continue;
    }
    if (typeof v !== 'string') {
      errors[key] = 'invalid-value';
      continue;
    }
    const s = v.trim();
    const limit = STRING_LIMITS[key];
    const allowed = ENUMS[key];
    const format = mode === 'edit' ? KEY_FORMATS[key] : undefined;
    if (key === 'title' && s === '') errors[key] = 'required';
    else if (limit !== undefined && s.length > limit) errors[key] = 'too-long';
    else if (allowed && !allowed.includes(s)) errors[key] = 'invalid-value';
    else if (format && s !== '' && !format.test(s)) errors[key] = 'invalid-value';
    else if (DATE_FIELDS.includes(key) && s !== '' && !isIsoDate(s)) errors[key] = 'invalid-date';
    else value[key] = s;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: value as CardPatch };
}

/** 새 카드: 패치 검증 + 제목 필수. */
export function validateNewCard(raw: unknown, fields: readonly FieldDef[]): Validated<CardPatch & { title: string }> {
  const v = validateCardPatch(raw, fields);
  if (!v.ok) return v;
  if (!v.value.title) return { ok: false, errors: { title: 'required' } };
  return { ok: true, value: { ...v.value, title: v.value.title } };
}

// ── 자동수집 승인
/** 검토 대화상자에서 사람이 확인한 값. kind 가 null 이면 종류를 모름(병합 이름 일치에서 종류를 거르지 않고, 새 카드는 신규 출시). */
export interface ApprovalInput { kind: Kind | null; title: string; partner: string; date: string; productId: string; link: string }

/** 제목은 필수, 날짜는 빈 값(미정) 또는 실제 날짜, 상품 ID·링크는 빈 값 또는 카드 API 와 같은 형식, 종류는 null(모름)·목록 값이고 키가 없으면 신규 출시(옛 호출 대비). 값은 앞뒤 공백을 지운다. */
export function validateApproval(raw: unknown): Validated<ApprovalInput> {
  const o = asRecord(raw);
  const errors: FieldErrors = {};
  const str = (k: Exclude<keyof ApprovalInput, 'kind'>, limit: number): string => {
    const v = o[k] ?? '';
    if (typeof v !== 'string') {
      errors[k] = 'invalid-value';
      return '';
    }
    const s = v.trim();
    if (s.length > limit) errors[k] = 'too-long';
    return s;
  };
  const title = str('title', LIMITS.title);
  const partner = str('partner', LIMITS.partner);
  const date = str('date', LIMITS.title);
  const productId = str('productId', LIMITS.productId);
  const link = str('link', LIMITS.link);
  if (!errors.title && title === '') errors.title = 'required';
  if (!errors.date && date !== '' && !isIsoDate(date)) errors.date = 'invalid-date';
  if (!errors.productId && productId !== '' && !PRODUCT_ID_FORMAT.test(productId)) errors.productId = 'invalid-value';
  if (!errors.link && link !== '' && !LINK_FORMAT.test(link)) errors.link = 'invalid-value';
  const kind = o.kind === undefined ? 'release' : o.kind;
  if (kind !== null && (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind))) errors.kind = 'invalid-value';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { kind: kind as Kind | null, title, partner, date, productId, link } };
}

// ── 사용자 정의 필드 정의
export interface FieldInput { name: string; type: FieldType; options: string[]; hidden: boolean }

/**
 * 필드 정의 검증. selfId 는 고치는 필드의 id(이름 중복 검사에서 뺀다), 새 필드는 null.
 * 선택지는 선택형에만 남기고 앞뒤 공백·빈 값·중복을 지운다.
 */
export function validateFieldInput(raw: unknown, fields: readonly FieldDef[], selfId: string | null): Validated<FieldInput> {
  const o = asRecord(raw);
  const errors: FieldErrors = {};
  const name = typeof o.name === 'string' ? o.name.trim() : '';
  if (o.name !== undefined && typeof o.name !== 'string') errors.name = 'invalid-value';
  else if (name === '') errors.name = 'required';
  else if (name.length > LIMITS.fieldName) errors.name = 'too-long';
  else if (fields.some((f) => f.id !== selfId && normalizeTitle(f.name) === normalizeTitle(name))) errors.name = 'duplicate';
  const type = o.type;
  if (typeof type !== 'string' || !(FIELD_TYPES as readonly string[]).includes(type)) errors.type = 'invalid-value';
  let options: string[] = [];
  if (type === 'select') {
    const list = o.options;
    if (!Array.isArray(list) || !list.every((x) => typeof x === 'string')) errors.options = 'invalid-value';
    else {
      options = [...new Set((list as string[]).map((x) => x.trim()).filter((x) => x !== ''))];
      if (options.length === 0) errors.options = 'required';
      else if (options.length > MAX_OPTIONS) errors.options = 'too-many';
      else if (options.some((x) => x.length > LIMITS.option)) errors.options = 'too-long';
    }
  }
  const hidden = o.hidden ?? false;
  if (typeof hidden !== 'boolean') errors.hidden = 'invalid-value';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, type: type as FieldType, options, hidden: hidden as boolean } };
}

export function blankCard(id: string, today: string, at: string): Card {
  return {
    id, kind: 'release', title: '', aliases: [], productId: '', link: '', partner: '', country: '', owner: '', genre: '', grade: '', ageRating: '',
    date: '', earlyDate: '', source: 'manual', collab: 'undecided', statusSince: today, supports: [], note: '', custom: {}, updatedAt: at,
  };
}

function mergeCustom(base: Record<string, string>, patch: Record<string, string>): Record<string, string> {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === '') delete out[k];
    else out[k] = v;
  }
  return out;
}

/** 패치를 적용한 새 카드. 협업 상태가 바뀌면 상태 시작일을 오늘로 한다. 원래 카드는 바꾸지 않는다. */
export function applyPatch(card: Card, patch: CardPatch, today: string, at: string): Card {
  const { custom, ...rest } = patch;
  const next: Card = { ...card, ...rest, custom: custom ? mergeCustom(card.custom, custom) : card.custom, updatedAt: at };
  if (patch.collab !== undefined && patch.collab !== card.collab) next.statusSince = today;
  return next;
}

/** 이력·CSV 용 글자 값. 배열은 ", " 로 잇는다. `custom:<id>` 는 사용자 정의 값. */
export function valueText(card: Card, field: string): string {
  if (field.startsWith('custom:')) return card.custom[field.slice('custom:'.length)] ?? '';
  const v = (card as unknown as Record<string, unknown>)[field];
  if (Array.isArray(v)) return v.join(', ');
  return typeof v === 'string' ? v : '';
}

/** 바뀐 필드 목록(편집 가능 필드 + 사용자 정의 필드). 한쪽이 null 이면 그쪽 값은 빈 값. */
export function diffCard(before: Card | null, after: Card | null): Change[] {
  const ids = [...new Set([...Object.keys(before?.custom ?? {}), ...Object.keys(after?.custom ?? {})])].sort();
  const keys = [...EDITABLE, ...ids.map((id) => `custom:${id}`)];
  return keys
    .map((field) => ({ field, from: before ? valueText(before, field) : '', to: after ? valueText(after, field) : '' }))
    .filter((c) => c.from !== c.to);
}

// ── 정렬과 날짜 격자
/** 날짜 순, 날짜 미정은 맨 뒤, 같으면 id 순. */
export function byDateThenId(a: { date: string; id: string }, b: { date: string; id: string }): number {
  if (a.date !== b.date) {
    if (!a.date) return 1;
    if (!b.date) return -1;
    return a.date.localeCompare(b.date);
  }
  return a.id.localeCompare(b.id);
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
