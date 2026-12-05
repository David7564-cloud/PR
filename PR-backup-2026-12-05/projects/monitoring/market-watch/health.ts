import type { JobRun } from '@shared/engine/job-runner';
import { addDays, dateRange } from '@synthetic/world';
import {
  GRACE_MINUTES, HISTORY_DAYS, JOB_SCHEDULE, slotTime, STALE_HOURS,
  type HealthStatus, type HistoryRow, type JobHealth, type JobId, type SlotStatus,
} from './domain';

const MINUTE = 60_000;
const HOUR = 3_600_000;

/**
 * 감시 구간(오늘 포함 최근 HISTORY_DAYS 일, since 이후)의 회차 상태. 예정 시각이 아직 안 됐고 실행 기록도 없는 회차는 뺀다.
 * 성공 실행이 하나라도 있으면 success, 실행은 있는데 모두 실패면 failed,
 * 기록이 없고 예정 + GRACE_MINUTES 가 지났으면 missed(= 실패), 아니면 pending.
 */
export function slotStatuses(jobId: JobId, runs: readonly JobRun[], since: string | null, today: string, now: string): SlotStatus[] {
  if (since === null) return [];
  const windowStart = addDays(today, -(HISTORY_DAYS - 1));
  const from = since > windowStart ? since : windowStart;
  const nowMs = Date.parse(now);
  const out: SlotStatus[] = [];
  for (const slot of dateRange(from, today)) {
    const due = Date.parse(slotTime(slot, jobId));
    const mine = runs.filter((r) => r.label === slot);
    // 예정 시각 전이라도 실행 기록이 있으면(일찍 돌린 회차) 그 결과를 보인다. 기록 없는 미래 회차만 뺀다.
    if (due > nowMs && mine.length === 0) continue;
    if (mine.some((r) => r.status === 'success')) out.push({ slot, status: 'success' });
    else if (mine.length > 0) out.push({ slot, status: 'failed' });
    else out.push({ slot, status: nowMs >= due + GRACE_MINUTES * MINUTE ? 'missed' : 'pending' });
  }
  return out;
}

/** 작업 헬스: 마지막 성공·최근 연속 실패(누락 포함)·지연 경고. */
export function jobHealth(jobId: JobId, runs: readonly JobRun[], since: string | null, today: string, now: string): JobHealth {
  const slots = slotStatuses(jobId, runs, since, today, now);
  const successes = runs
    .filter((r) => r.status === 'success' && r.finishedAt !== undefined)
    .map((r) => r.finishedAt as string)
    .sort();
  const lastSuccessAt = successes.length > 0 ? successes[successes.length - 1] : null;
  let consecutiveFailures = 0;
  for (let i = slots.length - 1; i >= 0; i--) {
    const st = slots[i].status;
    if (st === 'pending') continue;
    if (st === 'success') break;
    consecutiveFailures += 1;
  }
  const hasFailure = slots.some((s) => s.status === 'failed' || s.status === 'missed');
  const stale = lastSuccessAt === null ? hasFailure : Date.parse(now) - Date.parse(lastSuccessAt) > STALE_HOURS * HOUR;
  const status: HealthStatus = since === null && runs.length === 0 ? 'no-data' : stale ? 'stale' : consecutiveFailures > 0 ? 'failing' : 'ok';
  return { jobId, schedule: JOB_SCHEDULE[jobId], status, lastSuccessAt, consecutiveFailures, stale, slots };
}

/** 실행 기록 + 회차 누락 행. 최신순. 성공 실행이어도 앞선 시도의 실패 사유를 error 에 남긴다. */
export function historyRows(jobId: JobId, runs: readonly JobRun[], slots: readonly SlotStatus[]): HistoryRow[] {
  const rows: HistoryRow[] = runs.map((r) => ({
    key: r.id,
    jobId,
    slot: r.label,
    status: r.status === 'success' ? 'success' : 'failed',
    attempts: r.attempts,
    at: r.createdAt,
    error: [...r.attempts].reverse().find((a) => !a.ok)?.error ?? null,
  }));
  for (const s of slots) {
    if (s.status !== 'missed') continue;
    rows.push({ key: `missed-${jobId}-${s.slot}`, jobId, slot: s.slot, status: 'missed', attempts: [], at: slotTime(s.slot, jobId), error: 'MISSED_RUN' });
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
}
