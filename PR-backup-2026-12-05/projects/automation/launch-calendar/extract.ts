import { isIsoDate, type ExtractFailure, type ExtractResult, type ExtractSignal } from './domain';

/** MockLLM task 이름. */
export const EXTRACT_TASK = 'launch-calendar.extract';

// 합성 데이터 명명 규칙(synthetic-data/names.ts)에 맞춘 패턴.
const TITLE_RE = /\bProject [A-Z][a-z]+ \d{2}\b/g;
const PARTNER_RE = /\bStudio [A-Z][a-z]+-\d{2}\b/;
// 앞뒤가 숫자가 아니어야 한다: `2026-07-01T10:00` 은 날짜로 읽고, `2026-07-010`·`12026-07-01` 은 날짜로 보지 않는다.
const DATE_RE = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g;
const SCHEDULE_RE = /공개 예정|오픈 목표|공개일|release|launch/i;

/**
 * 규칙 기반 일정 추출(MockLLM 규칙). 결정적: 같은 입력 → 같은 출력. 실제 AI 를 부르지 않는다.
 * 신뢰도(임의 가중치): 제목+날짜 0.5, 파트너 +0.15, 일정 표현 +0.25, 날짜 여러 개 -0.2, 콘텐츠 이름 여러 개 -0.2.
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
  if (!title) return { ok: false, reason: 'no-title', confidence: 0, signals };
  if (dates.length === 0) return { ok: false, reason: 'no-date', confidence: 0, signals };
  const date = dates[0];
  if (!isIsoDate(date)) return { ok: false, reason: 'invalid-date', confidence: 0, signals };
  let c = 0.5;
  if (partner) c += 0.15;
  if (signals.includes('schedule-phrase')) c += 0.25;
  if (signals.includes('multiple-dates')) c -= 0.2;
  if (signals.includes('multiple-titles')) c -= 0.2;
  return { ok: true, title, date, partner, confidence: Math.round(Math.min(1, Math.max(0, c)) * 100) / 100, signals };
}

const SIGNALS: readonly string[] = ['title', 'multiple-titles', 'partner', 'date', 'multiple-dates', 'schedule-phrase'];
const FAILURES: readonly string[] = ['no-title', 'no-date', 'invalid-date', 'invalid-output'];
const INVALID_OUTPUT: ExtractResult = { ok: false, reason: 'invalid-output', confidence: 0, signals: [] };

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
    const { title, date, partner, confidence } = o;
    if (typeof title !== 'string' || title.trim() === '') return INVALID_OUTPUT;
    if (typeof date !== 'string' || !isIsoDate(date)) return INVALID_OUTPUT;
    if (partner !== null && typeof partner !== 'string') return INVALID_OUTPUT;
    if (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) return INVALID_OUTPUT;
    return { ok: true, title, date, partner, confidence, signals: sig };
  }
  if (o.ok === false && typeof o.reason === 'string' && FAILURES.includes(o.reason) && o.confidence === 0) {
    return { ok: false, reason: o.reason as ExtractFailure, confidence: 0, signals: sig };
  }
  return INVALID_OUTPUT;
}
