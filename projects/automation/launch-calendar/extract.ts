import { isIsoDate, KINDS, LINK_FORMAT, PRODUCT_ID_FORMAT, type ExtractFailure, type ExtractResult, type ExtractSignal, type Kind } from './domain';

/** MockLLM task 이름. */
export const EXTRACT_TASK = 'launch-calendar.extract';

// 합성 데이터 명명 규칙(synthetic-data/names.ts, launch-world.ts)에 맞춘 패턴.
const TITLE_RE = /\bProject [A-Z][a-z]+ \d{2}\b/g;
const PARTNER_RE = /\bStudio [A-Z][a-z]+-\d{2}\b/;
// 앞뒤가 숫자가 아니어야 한다: `2026-07-01T10:00` 은 날짜로 읽고, `2026-07-010`·`12026-07-01` 은 날짜로 보지 않는다.
const DATE_RE = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g;
const SCHEDULE_RE = /공개 예정|오픈 목표|공개일|release|launch/i;
// 상품 ID 뒤에 하이픈·영문·숫자가 더 이어지면(pid-1234-5) 읽지 않는다. 문장부호·한글은 끊는다.
const PRODUCT_ID_RE = /\bpid-\d{4}(?![-\w])/;
// 링크는 소문자·숫자 낱말을 하이픈 하나로 이은 경로. 대문자·밑줄·하위 경로·끝 하이픈이 이어지면 읽지 않는다.
const LINK_RE = /\bvstore\/[a-z0-9]+(?:-[a-z0-9]+)*(?![\w/-])/;
// 종류 표현은 낱말로만 본다: 앞에 글자가 붙으면(비업데이트·pre-update) 아니다. 한글 조사는 뒤에 붙어도 된다(업데이트가).
const UPDATE_RE = /(?<![\p{L}\p{N}_-])(?:업데이트|updates?(?![\p{L}\p{N}_]))/iu;
// 부정 표현(업데이트 없음·업데이트 예정(은) 없음·업데이트는/가 없…·no update(s))은 지운 뒤 남은 문장에서 업데이트 낱말을 찾는다.
const NEGATED_UPDATE_RE = /(?<![\p{L}\p{N}_-])(?:업데이트\s*(?:예정\s*)?(?:은|는|이|가|도)?\s*없|no\s+updates?(?![\p{L}\p{N}_]))/giu;
// 응답 검증 형식(PRODUCT_ID_FORMAT·LINK_FORMAT)은 domain.ts 에 있다: 추출 규칙이 내는 모양과 같고 카드 API 도 같은 형식을 쓴다.

/**
 * 규칙 기반 일정 추출(MockLLM 규칙). 결정적: 같은 입력 → 같은 출력. 실제 AI 를 부르지 않는다.
 * 신뢰도(이 데모에서 정한 가중치): 제목+날짜 0.5, 파트너 +0.15, 일정 표현 +0.25, 상품 ID 나 링크 +0.1,
 * 날짜 여러 개 -0.2, 콘텐츠 이름 여러 개 -0.2. 0~1 로 자른다.
 */
export function extractSchedule(text: string): ExtractResult {
  const signals: ExtractSignal[] = [];
  const titles = [...new Set(text.match(TITLE_RE) ?? [])];
  const title = titles[0] ?? null;
  if (title) signals.push('title');
  if (titles.length > 1) signals.push('multiple-titles');
  const partner = PARTNER_RE.exec(text)?.[0] ?? null;
  if (partner) signals.push('partner');
  const dates: string[] = text.match(DATE_RE) ?? [];
  if (dates.length > 0) signals.push('date');
  if (dates.length > 1) signals.push('multiple-dates');
  if (SCHEDULE_RE.test(text)) signals.push('schedule-phrase');
  const productId = PRODUCT_ID_RE.exec(text)?.[0] ?? null;
  if (productId) signals.push('product-id');
  const link = LINK_RE.exec(text)?.[0] ?? null;
  if (link) signals.push('link');
  if (!title) return { ok: false, reason: 'no-title', confidence: 0, signals };
  if (dates.length === 0) return { ok: false, reason: 'no-date', confidence: 0, signals };
  const date = dates[0];
  if (!isIsoDate(date)) return { ok: false, reason: 'invalid-date', confidence: 0, signals };
  let c = 0.5;
  if (partner) c += 0.15;
  if (signals.includes('schedule-phrase')) c += 0.25;
  if (productId || link) c += 0.1;
  if (signals.includes('multiple-dates')) c -= 0.2;
  if (signals.includes('multiple-titles')) c -= 0.2;
  // 종류는 문장에 드러날 때만 정한다. 뉴스·회의록 문장에는 종류가 없어 비우고(null), 병합 이름 일치에서 종류를 거르지 않는다.
  // "업데이트 없음" 같은 부정 표현은 업데이트로 보지 않는다.
  const kind: Kind | null = UPDATE_RE.test(text.replace(NEGATED_UPDATE_RE, ' ')) ? 'update' : null;
  return { ok: true, title, date, partner, productId, link, kind, confidence: Math.round(Math.min(1, Math.max(0, c)) * 100) / 100, signals };
}

const SIGNALS: readonly string[] = ['title', 'multiple-titles', 'partner', 'date', 'multiple-dates', 'schedule-phrase', 'product-id', 'link'];
const FAILURES: readonly string[] = ['no-title', 'no-date', 'invalid-date', 'invalid-output'];
const INVALID_OUTPUT: ExtractResult = { ok: false, reason: 'invalid-output', confidence: 0, signals: [] };
const nullableString = (v: unknown): v is string | null => v === null || typeof v === 'string';
const nullableMatch = (v: unknown, re: RegExp): v is string | null => v === null || (typeof v === 'string' && re.test(v));

/**
 * AI 시뮬레이션 응답(`LLMResponse.data`)을 검증한다. 모양이 맞으면 그대로, 아니면 invalid-output 실패.
 * 실제 LLM 으로 바꿔도 같은 검증을 거치게 하려는 경계다.
 */
export function parseExtractResult(data: unknown): ExtractResult {
  if (typeof data !== 'object' || data === null) return INVALID_OUTPUT;
  const o = data as Record<string, unknown>;
  const signals = o.signals;
  if (!Array.isArray(signals) || !signals.every((s) => typeof s === 'string' && SIGNALS.includes(s))) return INVALID_OUTPUT;
  const sig = signals as ExtractSignal[];
  if (o.ok === true) {
    const { title, date, partner, productId, link, kind, confidence } = o;
    if (typeof title !== 'string' || title.trim() === '') return INVALID_OUTPUT;
    if (typeof date !== 'string' || !isIsoDate(date)) return INVALID_OUTPUT;
    if (!nullableString(partner) || !nullableMatch(productId, PRODUCT_ID_FORMAT) || !nullableMatch(link, LINK_FORMAT)) return INVALID_OUTPUT;
    if (kind !== null && (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind))) return INVALID_OUTPUT;
    if (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) return INVALID_OUTPUT;
    return { ok: true, title, date, partner, productId, link, kind: kind as Kind | null, confidence, signals: sig };
  }
  if (o.ok === false && typeof o.reason === 'string' && FAILURES.includes(o.reason) && o.confidence === 0) {
    return { ok: false, reason: o.reason as ExtractFailure, confidence: 0, signals: sig };
  }
  return INVALID_OUTPUT;
}
