import type { CsvColumn } from '@shared/demo-kit/csv';
import type { Genre, Region } from '@synthetic/names';
import type { Scenario } from '@synthetic/scenarios';

export const PO_ID = 'partner-outreach';
export const API = '/api/partner-outreach';
/** JobRunner 실행 이력 저장 키(데모 저장소 안). */
export const RUN_HISTORY_KEY = 'run-history';

/** 메일 초안 언어. 사이트 UI(ko/en)와 별개로 초안 본문은 templates.ts 의 데이터로 4개 언어를 만든다. */
export const MAIL_LANGS = ['ko', 'en', 'ja', 'zh'] as const;
export type MailLang = (typeof MAIL_LANGS)[number];

/** 가상 소스: 파트너 디렉터리 · 행사 참가 목록 · 외부 채널 신규 목록. */
export const SOURCES = ['directory', 'event', 'chart'] as const;
export type SourceKind = (typeof SOURCES)[number];

export const STATUSES = ['collected', 'excluded', 'ready', 'drafted', 'approved', 'sent', 'replied', 'bounced', 'invalid'] as const;
export type LeadStatus = (typeof STATUSES)[number];

/** 맞춤 문장 종류(personalize 규칙의 출력). */
export const HOOKS = ['catalog-fit', 'region-fit', 'new-format', 'general'] as const;
export type HookId = (typeof HOOKS)[number];

// 아래 수치는 모두 화면 가독성·테스트를 위해 임의로 정한 값이다.
export const COLLECT_BATCH = 8;
export const DRAFT_BATCH = 5;
export const DEFAULT_DAILY_CAP = 5;
export const CAP_OPTIONS = [1, 3, 5, 10, 20] as const;
export const CAP_RANGE = { min: 1, max: 20 } as const;
export const MAX_SEND_ATTEMPTS = 2;
export const EXCLUDE_THRESHOLD = 0.9;
export const REVIEW_THRESHOLD = 0.75;
export const LIMITS = { subject: 120, body: 2000 } as const;

export const CONTACT_EDITABLE: readonly LeadStatus[] = ['ready', 'drafted', 'invalid'];
export const SKIPPABLE: readonly LeadStatus[] = ['collected', 'ready', 'drafted', 'approved'];

export const pad3 = (n: number): string => String(n).padStart(3, '0');

/** 최소 연락처: 회사 대표 주소(@example.com)와 메일 언어만. 사람 이름·전화번호 필드는 없다. */
export interface Contact { email: string; language: MailLang }
export interface SourceCandidate { id: string; name: string; source: SourceKind; region: Region; contentType: Genre; contact: Contact | null }
export interface PartnerRef { name: string; email: string }
export interface MatchResult { partnerName: string; score: number; by: 'name' | 'email' }
/** stale = 초안을 만든 뒤 연락처 언어가 바뀌어 다시 만들어야 함(그때까지 승인 불가). */
export interface Draft { language: MailLang; subject: string; body: string; hook: HookId; edited: boolean; generatedAt: string; stale?: boolean }
export type BounceKind = 'soft' | 'hard';
export type SendOutcome = 'delivered' | 'soft-bounce' | 'hard-bounce';

export interface Lead {
  id: string;
  name: string;
  source: SourceKind;
  region: Region;
  contentType: Genre;
  contact: Contact | null;
  status: LeadStatus;
  /** 가장 비슷한 기존 파트너(제외 매칭 결과). REVIEW_THRESHOLD 미만이면 null. */
  match: MatchResult | null;
  excludedBy: 'match' | 'manual' | null;
  draft: Draft | null;
  /** 발송 큐 순서(승인·재대기 때마다 새 번호). */
  approvedSeq: number | null;
  sendAttempts: number;
  lastBounce: BounceKind | null;
  replyChecked: boolean;
  updatedAt: string;
}

export interface SendLog { leadId: string; date: string; attempt: number; outcome: SendOutcome }
export interface Settings { dryRun: boolean; dailyCap: number }

export interface PoState {
  seed: number;
  scenario: Scenario;
  /** 데모의 가상 "오늘". 시작 = 합성 세계 endDate, "다음 날로"로 하루씩 넘어간다. */
  today: string;
  partners: PartnerRef[];
  pool: SourceCandidate[];
  /** 수집(또는 중복으로 건너뜀) 처리한 풀 id. */
  consumed: string[];
  leads: Lead[];
  sends: SendLog[];
  settings: Settings;
  seq: { approved: number; added: number };
}

export interface LeadsData { leads: Lead[]; today: string; settings: Settings; sentToday: number; pendingPool: number }
export interface CollectResult { imported: number; duplicates: number; remaining: number }
export interface ScreenResult { excluded: number; ready: number; review: number }
export interface QueueResult { dryRun: boolean; planned: string[]; delivered: number; bounced: number; capLeft: number; waiting: number }
export interface RepliesResult { checked: number; replied: number }
export interface CleanupResult { requeued: number; invalidated: number }
export interface DraftEdit { subject: string; body: string }
export interface LeadFilter { status: LeadStatus | 'all'; query: string }

/** unchanged = 주소 무효(반송) 후보에 반송된 주소를 그대로 다시 넣음. */
export type FieldError = 'required' | 'too-long' | 'invalid-email' | 'invalid-language' | 'out-of-range' | 'invalid' | 'unchanged';
export type FieldErrors<K extends string> = Partial<Record<K, FieldError>>;
export type Validated<V, K extends string> = { ok: true; value: V } | { ok: false; errors: FieldErrors<K> };

const asRecord = (raw: unknown): Record<string, unknown> => (typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {});
const trimmed = (o: Record<string, unknown>, k: string): string => (typeof o[k] === 'string' ? (o[k] as string).trim() : '');

const EXAMPLE_EMAIL = /^[a-z0-9]+(?:[._-][a-z0-9]+)*@example\.com$/;

/** RFC 2606 예약 도메인 example.com 주소만 허용한다(실제 주소 입력 차단). */
export function isExampleEmail(s: string): boolean {
  return EXAMPLE_EMAIL.test(s.toLowerCase());
}

export function isMailLang(v: unknown): v is MailLang {
  return typeof v === 'string' && (MAIL_LANGS as readonly string[]).includes(v);
}

export function validateContact(raw: unknown): Validated<Contact, 'email' | 'language'> {
  const o = asRecord(raw);
  const email = trimmed(o, 'email').toLowerCase();
  const language = trimmed(o, 'language');
  const errors: FieldErrors<'email' | 'language'> = {};
  if (!email) errors.email = 'required';
  else if (!isExampleEmail(email)) errors.email = 'invalid-email';
  if (!isMailLang(language)) errors.language = 'invalid-language';
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { email, language: language as MailLang } };
}

export function validateDraftEdit(raw: unknown): Validated<DraftEdit, 'subject' | 'body'> {
  const o = asRecord(raw);
  const value: DraftEdit = {
    subject: trimmed(o, 'subject'),
    body: typeof o.body === 'string' ? o.body.replace(/\r\n/g, '\n').trim() : '',
  };
  const errors: FieldErrors<'subject' | 'body'> = {};
  for (const k of ['subject', 'body'] as const) {
    if (!value[k]) errors[k] = 'required';
    else if (value[k].length > LIMITS[k]) errors[k] = 'too-long';
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}

export function validateSettings(raw: unknown): Validated<Settings, 'dryRun' | 'dailyCap'> {
  const o = asRecord(raw);
  const errors: FieldErrors<'dryRun' | 'dailyCap'> = {};
  if (typeof o.dryRun !== 'boolean') errors.dryRun = 'invalid';
  const cap = o.dailyCap;
  if (typeof cap !== 'number' || !Number.isInteger(cap) || cap < CAP_RANGE.min || cap > CAP_RANGE.max) errors.dailyCap = 'out-of-range';
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { dryRun: o.dryRun as boolean, dailyCap: cap as number } };
}

// ── 발송 큐
export function sentOn(sends: readonly SendLog[], date: string): number {
  return sends.filter((s) => s.date === date).length;
}

/** 오늘 남은 발송 한도. 반송된 시도도 한도에 포함한다. */
export function capLeft(s: Pick<PoState, 'sends' | 'today' | 'settings'>): number {
  return Math.max(0, s.settings.dailyCap - sentOn(s.sends, s.today));
}

/** 발송 대기(approved) 후보를 승인 순서대로. */
export function sendQueue(leads: readonly Lead[]): Lead[] {
  return leads.filter((l) => l.status === 'approved').sort((a, b) => (a.approvedSeq ?? 0) - (b.approvedSeq ?? 0) || a.id.localeCompare(b.id));
}

/**
 * 보낼 것이 없었던 큐 실행의 이유. 대기열이 비었으면 'empty-queue', 대기가 있는데 오늘 한도를 다 썼으면 'daily-cap'.
 * 보낸(또는 dry-run 으로 보낼 예정인) 대상이 있으면 null. 빈 실행도 성공으로 기록하되 화면이 이유를 말한다.
 */
export function nothingToSend(q: QueueResult): 'empty-queue' | 'daily-cap' | null {
  if (q.planned.length > 0) return null;
  return q.waiting === 0 ? 'empty-queue' : 'daily-cap';
}

export function canDraft(l: Lead): boolean {
  return (l.status === 'ready' || l.status === 'drafted') && l.contact !== null;
}

// ── 목록
export function countByStatus(leads: readonly Lead[]): Record<LeadStatus, number> {
  const out = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<LeadStatus, number>;
  for (const l of leads) out[l.status] += 1;
  return out;
}

export function filterLeads(leads: readonly Lead[], f: LeadFilter): Lead[] {
  const q = f.query.trim().toLowerCase();
  return leads.filter(
    (l) => (f.status === 'all' || l.status === f.status) && (!q || l.name.toLowerCase().includes(q) || (l.contact?.email ?? '').includes(q)),
  );
}

// ── CSV
export const LEAD_CSV_COLUMNS: CsvColumn<Lead>[] = [
  { header: 'id', value: (l) => l.id },
  { header: 'name', value: (l) => l.name },
  { header: 'source', value: (l) => l.source },
  { header: 'region', value: (l) => l.region },
  { header: 'language', value: (l) => l.contact?.language ?? '' },
  { header: 'content_type', value: (l) => l.contentType },
  { header: 'status', value: (l) => l.status },
  { header: 'email', value: (l) => l.contact?.email ?? '' },
  { header: 'match_partner', value: (l) => l.match?.partnerName ?? '' },
  { header: 'match_score', value: (l) => (l.match ? Math.round(l.match.score * 100) : '') },
  { header: 'send_attempts', value: (l) => l.sendAttempts },
  { header: 'last_bounce', value: (l) => l.lastBounce ?? '' },
  { header: 'updated_at', value: (l) => l.updatedAt },
];
