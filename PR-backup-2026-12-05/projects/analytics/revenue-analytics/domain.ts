import type { Genre } from '@synthetic/names';
import type { Scenario } from '@synthetic/scenarios';
import { addDays, type CampaignKind } from '@synthetic/world';

export const RA_ID = 'revenue-analytics';
export const API = '/api/revenue-analytics';
export const STATE_KEY = 'state';
/** 처음에는 적재하지 않고 남겨 두는 최근 일수. 샘플 CSV 가 이 기간을 담는다(임의값). */
export const PENDING_DAYS = 7;
export const PERIODS = [7, 28, 90] as const;
export type Period = (typeof PERIODS)[number];
/** 신규 콘텐츠 누적 기간 선택지(공개 후 N일). */
export const NEW_WINDOWS = [7, 14, 28] as const;
export type NewWindow = (typeof NEW_WINDOWS)[number];
/** 공개 후 이 일수 안이면 신규 콘텐츠로 본다(임의값). */
export const NEW_CONTENT_DAYS = 60;
/** 출발 지수의 기준: 기준일까지 최근 이 일수 동안 콘텐츠별 일평균의 중앙값(임의값). */
export const BENCHMARK_DAYS = 28;
/** 출발 지수 구간 경계(임의값). */
export const TIER_FAST = 3;
export const TIER_STEADY = 1;
export const CSV_COLUMNS = ['date', 'content_id', 'channel_id', 'amount', 'units'] as const;
export const MAX_UPLOAD_CHARS = 2_000_000;
export const MAX_UPLOAD_ROWS = 20_000;
/** 보고서에 담는 문제 행 최대 수. 건수(counts)는 모두 센다. */
export const MAX_ISSUES = 200;
export const MAX_AMOUNT = 1_000_000_000;
export const ALL = 'all';

export const pad3 = (n: number): string => String(n).padStart(3, '0');

// ── 카탈로그(합성 세계에서 파생, 저장하지 않음)
export interface Channel { id: string; name: string; isHome: boolean }
export interface Content { id: string; name: string; partner: string; type: Genre; releaseDate: string }
export interface CampaignInfo { id: string; contentId: string; channelId: string; kind: CampaignKind; start: string; end: string }
export interface Catalog { channels: Channel[]; contents: Content[]; campaigns: CampaignInfo[]; dataStart: string; today: string }

// ── 적재된 일별 매출 행과 검증 전 원본 행
export interface FactRow { date: string; contentId: string; channelId: string; amount: number; units: number }
export interface RawRecord { line: number; columnsOk: boolean; date: string; contentId: string; channelId: string; amount: string; units: string }

// ── 검증 보고서
export type IssueKind = 'malformed' | 'duplicate' | 'existing' | 'missing-day';
export const ISSUE_KINDS: readonly IssueKind[] = ['malformed', 'duplicate', 'existing', 'missing-day'];
export type MalformedReason = 'column-count' | 'invalid-date' | 'out-of-range' | 'unknown-content' | 'unknown-channel' | 'invalid-amount' | 'invalid-units';
export interface Issue { kind: IssueKind; line: number | null; reason: MalformedReason | null; date: string; contentId: string; channelId: string }
export type FileError = 'empty' | 'missing-columns' | 'too-large' | 'too-many-rows' | 'unclosed-quote';
export type IssueCounts = Record<IssueKind, number>;
export interface ValidationReport {
  fileError: FileError | null;
  missingColumns: string[];
  totalRows: number;
  validRows: number;
  from: string | null;
  to: string | null;
  counts: IssueCounts;
  issues: Issue[];
  truncated: boolean;
}

// ── 적재 이력·업로드·저장 상태
export type IngestSource = 'initial' | 'upload' | 'auto';
export interface IngestLog { id: string; at: string; source: IngestSource; fileName: string | null; from: string | null; to: string | null; added: number; counts: IssueCounts }
export interface StagedUpload { id: string; fileName: string; report: ValidationReport; rows: FactRow[] }
export interface StagedView { id: string; fileName: string; report: ValidationReport }
export interface RaState {
  seed: number;
  scenario: Scenario;
  /** 데모의 "오늘" = 합성 세계 endDate */
  today: string;
  rows: FactRow[];
  ingests: IngestLog[];
  staged: StagedUpload | null;
  seq: { upload: number; ingest: number };
  firstLoadFailed: boolean;
  /** 자동 수집(또는 초기 적재)이 마지막으로 다룬 날짜. 그날 적재된 행이 없어도 다음 수집은 그 다음 날부터. */
  ingestCursor: string | null;
}

// ── API 응답
export interface DatasetView { catalog: Catalog; rows: FactRow[]; asOf: string | null; latestIngest: IngestLog | null; pendingDays: number }
export interface UploadsView { staged: StagedView | null; history: IngestLog[] }
export interface LoadResult { added: number; asOf: string | null; ingest: IngestLog }
export interface IngestNextResult { date: string | null; added: number }
export interface SampleFile { fileName: string; csv: string }

// ── 필터
export interface Filters { period: Period; channel: string; type: string }
export const DEFAULT_FILTERS: Filters = { period: 28, channel: ALL, type: ALL };

export const emptyCounts = (): IssueCounts => ({ malformed: 0, duplicate: 0, existing: 0, 'missing-day': 0 });
export const rowKey = (r: { date: string; contentId: string; channelId: string }): string => `${r.date}|${r.contentId}|${r.channelId}`;
export const seriesKey = (r: { contentId: string; channelId: string }): string => `${r.contentId}|${r.channelId}`;
/** 품질 문제 건수(이미 적재된 행은 문제가 아니라 건너뛴 것이므로 뺀다). */
export const qualityIssues = (c: IssueCounts): number => c.malformed + c.duplicate + c['missing-day'];

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function maxDate(rows: readonly { date: string }[]): string | null {
  let m: string | null = null;
  for (const r of rows) if (m === null || r.date > m) m = r.date;
  return m;
}

export function periodRange(asOf: string, days: number): { from: string; to: string } {
  return { from: addDays(asOf, -(days - 1)), to: asOf };
}

/** 채널·유형 필터(기간은 화면마다 따로 적용). */
export function applyFilters(rows: readonly FactRow[], catalog: Catalog, f: Pick<Filters, 'channel' | 'type'>): FactRow[] {
  const typeOf = new Map<string, string>(catalog.contents.map((c) => [c.id, c.type]));
  return rows.filter((r) => (f.channel === ALL || r.channelId === f.channel) && (f.type === ALL || typeOf.get(r.contentId) === f.type));
}

export function sumBetween(rows: readonly FactRow[], from: string, to: string): number {
  let s = 0;
  for (const r of rows) if (r.date >= from && r.date <= to) s += r.amount;
  return s;
}

/** (현재 − 이전) ÷ 이전. 이전이 0 이하면 비교할 수 없어 null. */
export function pctChange(cur: number, prev: number): number | null {
  return prev > 0 ? (cur - prev) / prev : null;
}

export function makeIngest(n: number, at: string, source: IngestSource, fileName: string | null, rows: readonly FactRow[], counts: IssueCounts): IngestLog {
  const dates = rows.map((r) => r.date).sort();
  return { id: `ing-${pad3(n)}`, at, source, fileName, from: dates[0] ?? null, to: dates[dates.length - 1] ?? null, added: rows.length, counts };
}
