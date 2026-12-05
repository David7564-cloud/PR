import type { CsvColumn } from '@shared/demo-kit/csv';
import type { JobAttempt, JobRun } from '@shared/engine/job-runner';
import type { Scenario } from '@synthetic/scenarios';
import type { MatchResult } from './match';

export const MW_ID = 'market-watch';
export const API = '/api/market-watch';
export const STATE_KEY = 'state';
/** 채널별 스냅샷 크기. */
export const TOP_N = 100;
/** 이 계단 이상 오르면 "급상승"(임의 기준값). */
export const RISER_MIN = 15;
/** 화면 변동 목록에 보이는 최대 항목 수. */
export const LIST_LIMIT = 10;
/** 리포트 목록별 최대 항목 수. */
export const REPORT_TOP = 5;
export const WATCH_LIMIT = 20;
/** 실행 이력 표에 보이는 최대 행 수. */
export const HISTORY_LIMIT = 60;
/** 리포트를 받는 가상 주소(RFC 2606 예약 도메인). 실제 발송 없음. */
export const REPORT_TO = 'market-team@example.com';

// ── 작업과 일정
export const JOB_IDS = ['catalog-sync', 'rank-collect', 'report-build'] as const;
export type JobId = (typeof JOB_IDS)[number];
/** 작업별 매일 예정 시각(가상 시각, UTC 표기). */
export const JOB_SCHEDULE: Record<JobId, string> = { 'catalog-sync': '07:00', 'rank-collect': '08:00', 'report-build': '08:30' };
/** 헬스 판정에 쓰는 최근 회차 수(오늘 포함). */
export const HISTORY_DAYS = 14;
/** 예정 시각 뒤 이 시간이 지나도 실행 기록이 없으면 회차 누락(임의값). */
export const GRACE_MINUTES = 120;
/** 마지막 성공이 이보다 오래되면 지연 경고(임의값). */
export const STALE_HOURS = 36;
export const MAX_RETRIES = 2;
/** 작업별로 남기는 실행 기록 수. 넘으면 오래된 것부터 버리되 회차 결과를 정하는 실행은 남긴다(jobs.ts pruneRuns). */
export const RUN_HISTORY_LIMIT = 200;
/** n 번째 실패 뒤 BACKOFF_BASE_MS·2^(n-1) 만큼 기다린다(가상 시각). */
export const BACKOFF_BASE_MS = 30_000;
/** 시도 한 번이 가상 시각에서 걸리는 시간(임의값). */
export const ATTEMPT_MS = 20_000;

export const pad2 = (n: number): string => String(n).padStart(2, '0');
export const pad3 = (n: number): string => String(n).padStart(3, '0');

// ── 랭킹·변동
export interface Channel { id: string; name: string }
export interface RankRow { rank: number; itemId: string; name: string }
export interface DiffEntry { itemId: string; name: string; rank: number | null; prevRank: number | null; delta: number | null }
export interface SnapshotDiff { hasPrev: boolean; newEntries: DiffEntry[]; risers: DiffEntry[]; dropouts: DiffEntry[] }
export interface SnapshotRow extends RankRow {
  prevRank: number | null;
  /** 이전 순위 - 현재 순위(양수 = 상승). 이전에 없었으면 null. */
  delta: number | null;
  isNew: boolean;
  match: MatchResult;
  watched: boolean;
}
export interface SnapshotData {
  channels: Channel[];
  channel: Channel | null;
  /** 수집된 날짜(최신 먼저) */
  dates: string[];
  date: string | null;
  prevDate: string | null;
  gapDays: number | null;
  rows: SnapshotRow[];
  diff: SnapshotDiff;
  thresholds: { match: number; review: number };
  catalogStale: boolean;
}

// ── 관심 목록
export interface WatchItem { itemId: string; name: string; addedAt: string }
export interface WatchRank { channelId: string; rank: number | null; prevRank: number | null; delta: number | null }
export interface WatchRow extends WatchItem { match: MatchResult; ranks: WatchRank[] }
export interface WatchData { channels: Channel[]; date: string | null; items: WatchRow[]; limit: number }

// ── 헬스·이력
export type SlotState = 'success' | 'failed' | 'missed' | 'pending';
export interface SlotStatus { slot: string; status: SlotState }
export type HealthStatus = 'ok' | 'failing' | 'stale' | 'no-data';
export interface JobHealth {
  jobId: JobId;
  schedule: string;
  status: HealthStatus;
  lastSuccessAt: string | null;
  consecutiveFailures: number;
  stale: boolean;
  slots: SlotStatus[];
}
export interface HistoryRow {
  key: string;
  jobId: JobId;
  slot: string;
  status: 'success' | 'failed' | 'missed';
  attempts: JobAttempt[];
  /** 실행 시작 시각(누락이면 예정 시각) */
  at: string;
  error: string | null;
}
export interface JobsData { now: string; today: string; jobs: JobHealth[]; history: HistoryRow[]; reports: string[] }
export interface RunResponse { runs: JobRun[] }

// ── 리포트
export interface ReportChannel {
  channel: Channel;
  prevDate: string | null;
  counts: { newEntries: number; risers: number; dropouts: number };
  newEntries: DiffEntry[];
  risers: DiffEntry[];
  dropouts: DiffEntry[];
}
export interface Opportunity { channelId: string; itemId: string; name: string; rank: number; score: number }
export interface ReportData { date: string; builtAt: string; to: string; channels: ReportChannel[]; opportunities: Opportunity[]; watch: WatchRow[] }

// ── 저장 상태
export interface MwState {
  seed: number;
  scenario: Scenario;
  /** 데모의 "오늘" = 합성 세계 endDate */
  today: string;
  /** 가상 시각(ISO). 작업 실행만 앞으로 움직인다. */
  clock: string;
  /** 랭킹을 수집한 날짜(오름차순) */
  collected: string[];
  /** 리포트를 만든 날짜 → 작성 시각 */
  reports: Record<string, string>;
  /** 리포트를 만든 날짜 → 그때의 관심 목록 순위(리포트에 고정. 뒤에 관심 목록을 바꿔도 지난 리포트는 그대로). 없으면 빈 목록 */
  reportWatch: Record<string, WatchRow[]>;
  /** 작업별 감시 시작 회차. null = 아직 한 번도 돌지 않음 */
  since: Record<JobId, string | null>;
  watchlist: WatchItem[];
}

export function isJobId(v: unknown): v is JobId {
  return typeof v === 'string' && (JOB_IDS as readonly string[]).includes(v);
}

export function slotTime(slot: string, jobId: JobId): string {
  return `${slot}T${JOB_SCHEDULE[jobId]}:00.000Z`;
}

export function backoffMs(failedAttempt: number): number {
  return BACKOFF_BASE_MS * 2 ** (failedAttempt - 1);
}

/**
 * 오류 시나리오 규칙(결정적, M8). 실패면 오류 코드, 아니면 null.
 * - 수집·카탈로그 작업은 모든 실행의 1차 시도가 실패한다(재시도로 회복).
 * - 오늘 회차의 랭킹 수집 첫 실행은 모든 시도가 실패한다(다시 실행하면 회복).
 * - 리포트 작업은 이 규칙으로 실패하지 않는다(수집이 없으면 별도로 NOT_COLLECTED).
 */
export function attemptError(scenario: Scenario, jobId: JobId, firstRunOfToday: boolean, attempt: number): string | null {
  if (scenario !== 'error' || jobId === 'report-build') return null;
  if (jobId === 'rank-collect' && firstRunOfToday) return 'SOURCE_UNAVAILABLE';
  return attempt === 1 ? 'SOURCE_TIMEOUT' : null;
}

/** date 보다 앞선 가장 늦은 날짜. 없으면 null. */
export function previousDate(dates: readonly string[], date: string): string | null {
  let best: string | null = null;
  for (const d of dates) if (d < date && (best === null || d > best)) best = d;
  return best;
}

/** 전일 대비 변동. curr 는 순위순이라고 가정한다. 이전이 없으면 비교하지 않는다. */
export function diffSnapshots(prev: readonly RankRow[] | null, curr: readonly RankRow[]): SnapshotDiff {
  if (!prev) return { hasPrev: false, newEntries: [], risers: [], dropouts: [] };
  const before = new Map(prev.map((r): [string, RankRow] => [r.itemId, r]));
  const now = new Set(curr.map((r) => r.itemId));
  const newEntries: DiffEntry[] = [];
  const risers: DiffEntry[] = [];
  for (const r of curr) {
    const p = before.get(r.itemId);
    if (!p) newEntries.push({ itemId: r.itemId, name: r.name, rank: r.rank, prevRank: null, delta: null });
    else if (p.rank - r.rank >= RISER_MIN) risers.push({ itemId: r.itemId, name: r.name, rank: r.rank, prevRank: p.rank, delta: p.rank - r.rank });
  }
  const dropouts: DiffEntry[] = prev
    .filter((p) => !now.has(p.itemId))
    .map((p) => ({ itemId: p.itemId, name: p.name, rank: null, prevRank: p.rank, delta: null }));
  risers.sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0) || (a.rank ?? 0) - (b.rank ?? 0));
  dropouts.sort((a, b) => (a.prevRank ?? 0) - (b.prevRank ?? 0));
  return { hasPrev: true, newEntries, risers, dropouts };
}

export const SNAPSHOT_CSV_COLUMNS: CsvColumn<SnapshotRow>[] = [
  { header: 'rank', value: (r) => r.rank },
  { header: 'item_id', value: (r) => r.itemId },
  { header: 'name', value: (r) => r.name },
  { header: 'prev_rank', value: (r) => r.prevRank },
  { header: 'delta', value: (r) => r.delta },
  { header: 'judgement', value: (r) => r.match.judgement },
  { header: 'score', value: (r) => r.match.score },
  { header: 'matched_title', value: (r) => r.match.matchName },
];
