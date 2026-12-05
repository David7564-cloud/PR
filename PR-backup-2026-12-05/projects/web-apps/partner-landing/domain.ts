import type { CsvColumn } from '@shared/demo-kit/csv';
import { GENRES, slug, type Genre } from '@synthetic/names';
import type { Scenario } from '@synthetic/scenarios';
import { addDays, dateRange } from '@synthetic/world';
import { LANDING_LANGS, type ApplicationError, type LandingLang } from './content';

export const PL_ID = 'partner-landing';
export const API = `/api/${PL_ID}`;
export const DEMO_ROUTE = `/demo/${PL_ID}`;
/** 통계 기간(데모의 오늘 포함 최근 N일). */
export const STATS_DAYS = 14;
export const MAX_MANAGERS = 30;
export const LIMITS = { managerName: 40, company: 60, contact: 40, email: 80, message: 500 } as const;
/** 데모 신청 폼이 받는 유일한 메일 도메인(RFC 2606 예약 도메인). */
export const DEMO_EMAIL_DOMAIN = 'example.com';

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const pad4 = (n: number) => String(n).padStart(4, '0');

export type Origin = 'live' | 'synthetic';
export interface ReferralManager { code: string; name: string; createdAt: string; source: 'seed' | 'manual' }
/** ref = null 은 직접 방문(추천 코드 없음·형식이 틀린 코드). */
export interface Visit { id: string; date: string; ref: string | null; lang: LandingLang; origin: Origin }
export interface ApplicationInput { company: string; contact: string; email: string; contentType: Genre; message: string }
/**
 * 신청. `visitId` 는 이 신청이 이어진 방문(한 방문에 신청 하나), 없으면 방문 없이 들어온 직접 신청.
 * `ref` 는 서버가 그 방문에서 정한 추천 코드, `lang` 은 신청할 때의 랜딩 언어(언어 행은 방문 언어로 센다).
 */
export interface Application extends ApplicationInput { id: string; date: string; ref: string | null; visitId: string | null; lang: LandingLang; origin: Origin }
export interface PlState {
  seed: number;
  scenario: Scenario;
  /** 데모의 오늘 = 합성 세계 endDate */
  today: string;
  managers: ReferralManager[];
  visits: Visit[];
  applications: Application[];
  /** 삭제한 담당자의 추천 코드(통계에서 '삭제된 담당자'와 '발급한 적 없는 코드'를 구분). */
  retiredCodes: string[];
  seq: { manager: number; visit: number; application: number; traffic: number };
  /** 오류 시나리오: 통계 첫 조회를 이미 한 번 실패시켰는지 */
  statsFailedOnce: boolean;
  /** 오류 시나리오: 신청서 첫 제출을 이미 한 번 실패시켰는지 */
  submitFailedOnce: boolean;
}

// ── 담당자·추천 코드
export const MANAGER_ERRORS = ['required', 'too-long', 'duplicate', 'too-many'] as const;
export type ManagerError = (typeof MANAGER_ERRORS)[number];

/**
 * 이름 비교 키: NFKC(전각 → 반각, 조합형 한글 → 완성형) + 공백 하나로 + 소문자.
 * 어느 문자 체계의 이름이든(한글·가나·한자) 글자를 지우지 않고 비교한다.
 */
export function managerNameKey(name: string): string {
  return stripInvisible(name).normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

/** 보이지 않는 서식 문자(\p{Cf}: 제로폭·BOM·소프트 하이픈 등)와 제어 문자(\p{Cc})를 지운다. */
export function stripInvisible(s: string): string {
  return s.replace(/[\p{Cf}\p{Cc}]+/gu, '');
}
/** 여러 줄 칸: 줄바꿈·탭은 남기고 나머지 서식·제어 문자를 지운다. */
function stripInvisibleKeepLines(s: string): string {
  return s.replace(/(?![\n\t])[\p{Cf}\p{Cc}]/gu, '');
}
/** 코드 포인트(글자) 수. 이모지·보조 평면 글자를 2로 세지 않는다. */
const charCount = (s: string) => [...s].length;

export function validateManagerName(raw: unknown, existing: readonly ReferralManager[]): { ok: true; value: string } | { ok: false; error: ManagerError } {
  // 보이지 않는 글자를 먼저 지운 뒤 필수·길이·중복을 본다(제로폭 문자만 있는 이름은 빈 이름).
  const name = typeof raw === 'string' ? stripInvisible(raw).trim().replace(/\s+/gu, ' ') : '';
  if (!name) return { ok: false, error: 'required' };
  if (charCount(name) > LIMITS.managerName) return { ok: false, error: 'too-long' };
  const key = managerNameKey(name);
  if (existing.some((m) => managerNameKey(m.name) === key)) return { ok: false, error: 'duplicate' };
  if (existing.length >= MAX_MANAGERS) return { ok: false, error: 'too-many' };
  return { ok: true, value: name };
}

const CODE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export function isReferralCode(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 32 && CODE.test(v);
}

/** 서버가 붙이는 방문 id 형식(`visit-0001`). */
export function isVisitId(v: unknown): v is string {
  return typeof v === 'string' && /^visit-\d{4,9}$/.test(v);
}

/**
 * 결정적 소문자 추천 코드: 이름 slug(최대 20자) + 등록 순번 2자리. 영문·숫자가 없으면 `ref`.
 * slug 전에 NFKD 로 전각 영숫자를 반각으로 바꾸고 발음 구별 기호를 뗀다(Ｄｅｍｏ → demo, Zoë → zoe).
 * 마지막 부분이 순번이므로 순번이 다르면 이름과 상관없이 코드가 다르다.
 */
export function referralCode(name: string, n: number): string {
  const ascii = name.normalize('NFKD').replace(/\p{M}+/gu, '');
  const base = slug(ascii).slice(0, 20).replace(/-+$/, '') || 'ref';
  return `${base}-${pad2(n)}`;
}

/** QR 에 담는 값: 이 포트폴리오 안의 데모 경로(해시 URL). 외부 도메인 없음. */
export function referralLink(code: string, lang: LandingLang): string {
  return `#${DEMO_ROUTE}?ref=${code}&hl=${lang}`;
}

// ── 신청 폼 검증
export const APPLICATION_FIELDS = ['company', 'contact', 'email', 'contentType', 'message', 'consent'] as const;
export type ApplicationField = (typeof APPLICATION_FIELDS)[number];
export type FieldErrors = Partial<Record<ApplicationField, ApplicationError>>;

/** 한 줄 칸: 보이지 않는 글자를 지우고 앞뒤 공백 제거. 여러 줄 칸(메시지)은 줄바꿈을 남긴다. */
const str = (v: unknown) => (typeof v === 'string' ? stripInvisible(v).trim() : '');
const multiline = (v: unknown) => (typeof v === 'string' ? stripInvisibleKeepLines(v).trim() : '');
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateApplication(raw: unknown): { ok: true; value: ApplicationInput } | { ok: false; errors: FieldErrors } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const company = str(r.company);
  const contact = str(r.contact);
  const email = str(r.email).toLowerCase();
  const contentType = str(r.contentType);
  const message = multiline(r.message);
  const errors: FieldErrors = {};
  if (!company) errors.company = 'required';
  else if (charCount(company) > LIMITS.company) errors.company = 'too-long';
  if (!contact) errors.contact = 'required';
  else if (charCount(contact) > LIMITS.contact) errors.contact = 'too-long';
  if (!email) errors.email = 'required';
  else if (charCount(email) > LIMITS.email) errors.email = 'too-long';
  else if (!EMAIL_SHAPE.test(email)) errors.email = 'invalid-email';
  else if (email.split('@')[1] !== DEMO_EMAIL_DOMAIN) errors.email = 'example-only';
  if (!contentType) errors.contentType = 'required';
  else if (!(GENRES as readonly string[]).includes(contentType)) errors.contentType = 'invalid-type';
  if (charCount(message) > LIMITS.message) errors.message = 'too-long';
  if (r.consent !== true) errors.consent = 'consent';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { company, contact, email, contentType: contentType as Genre, message } };
}

// ── 통계
export interface CountRow { visits: number; applications: number; rate: number | null }
export interface ManagerStat extends CountRow {
  code: string | null;
  name: string | null;
  registered: boolean;
  /** 등록되지 않은 코드 행에만: 삭제한 담당자의 코드면 true, 발급한 적 없는 코드면 false. */
  retired?: boolean;
}
export interface DayStat { date: string; visits: number; applications: number }
export interface LangStat extends CountRow { lang: LandingLang }
export interface StatsData {
  today: string;
  from: string;
  totals: { visits: number; applications: number; attributed: number; rate: number | null };
  byManager: ManagerStat[];
  byDay: DayStat[];
  byLang: LangStat[];
}

export const conversionRate = (applications: number, visits: number): number | null => (visits > 0 ? applications / visits : null);

/**
 * 최근 days 일(오늘 포함) 통계.
 * 전환율 = 추천 코드가 붙은 신청 수 ÷ 추천 코드가 붙은 방문 수. 코드 없는 신청·방문은 '직접' 행(code=null, 전환율 없음)과
 * 합계·일자 행에만 들어간다(합계의 전환율 분모도 추천 방문). 언어 행은 추천 방문과, 그 방문에 이어진 신청을 **방문 언어**로 센다
 * (방문 뒤 랜딩 언어를 바꿔 신청해도 분자·분모가 같은 언어). 서버는 방문 하나에 신청 하나만 이어 주므로 전환율은 1 을 넘지 않는다.
 * 담당자 행 순서: 등록 순 → 등록되지 않은 코드(삭제된 담당자·발급한 적 없는 코드, 사전순, `retired` 로 구분) → 직접.
 */
export function aggregateStats(
  s: Pick<PlState, 'today' | 'managers' | 'visits' | 'applications'> & { retiredCodes?: readonly string[] },
  days = STATS_DAYS,
): StatsData {
  const from = addDays(s.today, -(days - 1));
  const inRange = (d: string) => d >= from && d <= s.today;
  const visits = s.visits.filter((v) => inRange(v.date));
  const apps = s.applications.filter((a) => inRange(a.date));
  const attributed = apps.filter((a): a is Application & { ref: string } => a.ref !== null);
  const names = new Map(s.managers.map((m) => [m.code, m.name]));
  const retired = new Set(s.retiredCodes ?? []);
  const visitLang = new Map(s.visits.map((v) => [v.id, v.lang]));
  const langOf = (a: Application) => (a.visitId !== null ? (visitLang.get(a.visitId) ?? a.lang) : a.lang);
  const referred = visits.filter((v): v is Visit & { ref: string } => v.ref !== null);
  const unknown = [...new Set([...referred.map((v) => v.ref), ...attributed.map((a) => a.ref)])].filter((c) => !names.has(c)).sort();
  const byManager: ManagerStat[] = [...s.managers.map((m) => m.code), ...unknown].map((code) => {
    const v = referred.filter((x) => x.ref === code).length;
    const a = attributed.filter((x) => x.ref === code).length;
    const row: ManagerStat = { code, name: names.get(code) ?? null, registered: names.has(code), visits: v, applications: a, rate: conversionRate(a, v) };
    if (!row.registered) row.retired = retired.has(code);
    return row;
  });
  const directApps = apps.length - attributed.length;
  const directVisits = visits.length - referred.length;
  if (directApps > 0 || directVisits > 0) byManager.push({ code: null, name: null, registered: false, visits: directVisits, applications: directApps, rate: null });
  const byDay = dateRange(from, s.today).map((date) => ({
    date,
    visits: visits.filter((v) => v.date === date).length,
    applications: apps.filter((a) => a.date === date).length,
  }));
  const byLang = LANDING_LANGS.map((lang) => {
    const v = referred.filter((x) => x.lang === lang).length;
    const a = attributed.filter((x) => langOf(x) === lang).length;
    return { lang, visits: v, applications: a, rate: conversionRate(a, v) };
  });
  return {
    today: s.today,
    from,
    totals: { visits: visits.length, applications: apps.length, attributed: attributed.length, rate: conversionRate(attributed.length, referred.length) },
    byManager,
    byDay,
    byLang,
  };
}

/** 통계 CSV 한 줄(긴 형식): dimension = manager | day | lang. */
export interface StatsCsvRow { dimension: 'manager' | 'day' | 'lang'; key: string; label: string; visits: number; applications: number; rate: number | null }

export function statsCsvRows(st: StatsData): StatsCsvRow[] {
  return [
    ...st.byManager.map((m) => ({ dimension: 'manager' as const, key: m.code ?? 'direct', label: m.name ?? m.code ?? 'direct', visits: m.visits, applications: m.applications, rate: m.rate })),
    // 일자 행의 신청 수에는 직접 유입이 섞여 있다(전환율 = 추천 코드가 붙은 신청 ÷ 방문). 100% 를 넘는 거짓 비율이 되지 않게 비운다.
    ...st.byDay.map((d) => ({ dimension: 'day' as const, key: d.date, label: d.date, visits: d.visits, applications: d.applications, rate: null })),
    ...st.byLang.map((l) => ({ dimension: 'lang' as const, key: l.lang, label: l.lang, visits: l.visits, applications: l.applications, rate: l.rate })),
  ];
}

export const STATS_CSV_COLUMNS: CsvColumn<StatsCsvRow>[] = [
  { header: 'dimension', value: (r) => r.dimension },
  { header: 'key', value: (r) => r.key },
  { header: 'label', value: (r) => r.label },
  { header: 'visits', value: (r) => r.visits },
  { header: 'applications', value: (r) => r.applications },
  { header: 'conversion_rate', value: (r) => (r.rate === null ? null : r.rate.toFixed(4)) },
];
