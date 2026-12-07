import { addDays } from '@synthetic/world';
import { readRecords } from './csv-parse';
import {
  dayKey, emptyCounts, isIsoDate, MAX_AMOUNT, MAX_ISSUES, rowKey, seriesKey,
  type Catalog, type FactRow, type FileError, type Issue, type MalformedReason, type RawRecord, type ValidationReport,
} from './domain';

export interface ValidationContext {
  contents: ReadonlySet<string>;
  channels: ReadonlySet<string>;
  payments: ReadonlySet<string>;
  /** 이미 적재된 행 키(rowKey) */
  existing: ReadonlySet<string>;
  /** 받을 수 있는 날짜 범위(카탈로그의 데이터 시작일 ~ 오늘). 밖이면 out-of-range. */
  from: string;
  to: string;
  /** 시리즈(콘텐츠|채널)별 이미 적재된 마지막 날짜. 업로드와의 틈을 누락일로 잡는 시작점. */
  lastLoaded: ReadonlyMap<string, string>;
}
export interface ValidationResult { report: ValidationReport; rows: FactRow[] }
export interface DayRef { date: string; contentId: string; channelId: string }

const INT_RE = /^\d{1,12}$/;
const intOk = (s: string) => INT_RE.test(s) && Number(s) <= MAX_AMOUNT;

export function contextFor(catalog: Catalog, existing: ReadonlySet<string>): ValidationContext {
  const lastLoaded = new Map<string, string>();
  for (const key of existing) {
    const [date, contentId, channelId] = key.split('|');
    const k = seriesKey({ contentId, channelId });
    const prev = lastLoaded.get(k);
    if (prev === undefined || date > prev) lastLoaded.set(k, date);
  }
  return {
    contents: new Set(catalog.contents.map((c) => c.id)),
    channels: new Set(catalog.channels.map((c) => c.id)),
    payments: new Set(catalog.payments.map((p) => p.id)),
    existing,
    from: catalog.dataStart,
    to: catalog.today,
    lastLoaded,
  };
}

export const keysOf = (rows: readonly FactRow[]): Set<string> => new Set(rows.map(rowKey));

/** 순서: 열 개수 → 날짜 → 기간 → 콘텐츠 → 채널 → 결제수단 → 금액 → 건수 → 구매자 수(건수 이하) → 취소 금액(금액 이하). */
function malformedReason(r: RawRecord, ctx: ValidationContext): MalformedReason | null {
  if (!r.columnsOk) return 'column-count';
  if (!isIsoDate(r.date)) return 'invalid-date';
  if (r.date < ctx.from || r.date > ctx.to) return 'out-of-range';
  if (!ctx.contents.has(r.contentId)) return 'unknown-content';
  if (!ctx.channels.has(r.channelId)) return 'unknown-channel';
  if (!ctx.payments.has(r.paymentId)) return 'unknown-payment';
  if (!intOk(r.amount)) return 'invalid-amount';
  if (!intOk(r.units)) return 'invalid-units';
  if (!intOk(r.buyers) || Number(r.buyers) > Number(r.units)) return 'invalid-buyers';
  if (!intOk(r.cancelAmount) || Number(r.cancelAmount) > Number(r.amount)) return 'invalid-cancel';
  return null;
}

/**
 * 같은 콘텐츠·채널 시리즈 안에서 첫 날짜와 끝 날짜 사이에 빠진 날짜. 콘텐츠·채널·날짜순.
 * 결제수단이 달라도 같은 날은 하나로 본다.
 * lastLoaded 에 그 시리즈의 이미 적재된 마지막 날짜가 있고 업로드 첫 날짜보다 앞이면 그 다음 날부터 본다.
 * covered(dayKey) 에 든 날짜(형식 오류로 걸러진 행 등)는 누락일로 세지 않는다.
 */
export function missingDays(
  rows: readonly FactRow[],
  lastLoaded: ReadonlyMap<string, string> = new Map(),
  covered: ReadonlySet<string> = new Set(),
): DayRef[] {
  const series = new Map<string, { contentId: string; channelId: string; dates: Set<string> }>();
  for (const r of rows) {
    const k = seriesKey(r);
    const s = series.get(k) ?? { contentId: r.contentId, channelId: r.channelId, dates: new Set<string>() };
    s.dates.add(r.date);
    series.set(k, s);
  }
  const out: DayRef[] = [];
  for (const k of [...series.keys()].sort()) {
    const s = series.get(k)!;
    const dates = [...s.dates].sort();
    const last = lastLoaded.get(k);
    if (last !== undefined && last < dates[0]) dates.unshift(last);
    for (let i = 1; i < dates.length; i++) {
      for (let d = addDays(dates[i - 1], 1); d < dates[i]; d = addDays(d, 1)) {
        const ref = { date: d, contentId: s.contentId, channelId: s.channelId };
        if (!covered.has(dayKey(ref))) out.push(ref);
      }
    }
  }
  return out;
}

export function emptyReport(fileError: FileError | null = null, missingColumns: string[] = []): ValidationReport {
  return { fileError, missingColumns, totalRows: 0, validRows: 0, from: null, to: null, counts: emptyCounts(), issues: [], truncated: false };
}

/**
 * 원본 행 검증. 순서: 형식 오류(malformedReason 순서) → 파일 안 중복 → 이미 적재된 행.
 * 통과한 행만 rows 로 돌려주고, 누락일은 경고로만 기록한다(적재를 막지 않음).
 */
export function validateRecords(records: readonly RawRecord[], ctx: ValidationContext): ValidationResult {
  const report = emptyReport();
  const add = (issue: Issue) => {
    report.counts[issue.kind] += 1;
    if (report.issues.length < MAX_ISSUES) report.issues.push(issue);
  };
  const seen = new Set<string>();
  const covered = new Set<string>();
  const rows: FactRow[] = [];
  for (const r of records) {
    const ref = { date: r.date, contentId: r.contentId, channelId: r.channelId, paymentId: r.paymentId };
    const reason = malformedReason(r, ctx);
    if (reason) {
      add({ kind: 'malformed', line: r.line, reason, ...ref });
      if (isIsoDate(r.date)) covered.add(dayKey(ref));
      continue;
    }
    const key = rowKey(ref);
    if (seen.has(key)) {
      add({ kind: 'duplicate', line: r.line, reason: null, ...ref });
      continue;
    }
    seen.add(key);
    if (ctx.existing.has(key)) {
      add({ kind: 'existing', line: r.line, reason: null, ...ref });
      continue;
    }
    rows.push({ ...ref, amount: Number(r.amount), units: Number(r.units), buyers: Number(r.buyers), cancelAmount: Number(r.cancelAmount) });
  }
  for (const gap of missingDays(rows, ctx.lastLoaded, covered)) add({ kind: 'missing-day', line: null, reason: null, ...gap, paymentId: '' });
  const dates = rows.map((r) => r.date).sort();
  report.totalRows = records.length;
  report.validRows = rows.length;
  report.from = dates[0] ?? null;
  report.to = dates[dates.length - 1] ?? null;
  report.truncated = Object.values(report.counts).reduce((a, b) => a + b, 0) > report.issues.length;
  return { report, rows };
}

export function validateCsv(text: string, ctx: ValidationContext): ValidationResult {
  const read = readRecords(text);
  if (read.fileError) return { report: emptyReport(read.fileError, read.missingColumns), rows: [] };
  return validateRecords(read.records, ctx);
}

/** 파일 오류가 없고 적재할 행이 하나라도 있어야 적재할 수 있다. */
export function canLoad(report: ValidationReport): boolean {
  return report.fileError === null && report.validRows > 0;
}
