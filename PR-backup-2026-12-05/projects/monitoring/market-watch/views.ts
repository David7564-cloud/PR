import { MockApiError, type HandlerContext } from '@shared/mock-api/types';
import type { ScenarioWorld } from '@synthetic/scenarios';
import { daysBetween } from '@synthetic/world';
import {
  diffSnapshots, HISTORY_LIMIT, JOB_IDS, previousDate, WATCH_LIMIT,
  type Channel, type HistoryRow, type JobHealth, type MwState, type RankRow, type SnapshotData, type SnapshotRow, type WatchData, type WatchRow,
} from './domain';
import { dailyRanking, externalChannels, ourCatalog } from './generator';
import { historyRows, jobHealth } from './health';
import { MATCH_THRESHOLD, matchToCatalog, REVIEW_THRESHOLD } from './match';
import { loadRuns } from './state';

const rankIndex = (rows: readonly RankRow[]): Map<string, number> => new Map(rows.map((r): [string, number] => [r.itemId, r.rank]));

export function latestCollected(s: MwState): string | null {
  return s.collected.length > 0 ? s.collected[s.collected.length - 1] : null;
}

/** 작업 3개의 헬스와 합친 실행 이력(최신순, 최대 HISTORY_LIMIT). */
export async function healthOf(ctx: HandlerContext, s: MwState): Promise<{ jobs: JobHealth[]; history: HistoryRow[] }> {
  const jobs: JobHealth[] = [];
  const history: HistoryRow[] = [];
  for (const jobId of JOB_IDS) {
    const runs = await loadRuns(ctx, jobId);
    const h = jobHealth(jobId, runs, s.since[jobId], s.today, s.clock);
    jobs.push(h);
    history.push(...historyRows(jobId, runs, h.slots));
  }
  history.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
  return { jobs, history: history.slice(0, HISTORY_LIMIT) };
}

/** 채널·수집일 스냅샷과 전일 대비·판정. 채널이 없으면 NOT_FOUND, 수집 안 한 날짜면 NOT_COLLECTED. */
export function snapshotView(world: ScenarioWorld, s: MwState, q: { channel?: string; date?: string }, catalogStale: boolean): SnapshotData {
  const channels = externalChannels(world);
  let channel: Channel | null = channels.length > 0 ? channels[0] : null;
  if (q.channel) {
    channel = channels.find((c) => c.id === q.channel) ?? null;
    if (!channel) throw new MockApiError('NOT_FOUND', `채널 없음: ${q.channel}`);
  }
  let date = latestCollected(s);
  if (q.date) {
    if (!s.collected.includes(q.date)) throw new MockApiError('NOT_COLLECTED', `수집되지 않은 날짜: ${q.date}`);
    date = q.date;
  }
  const base = { channels, channel, dates: [...s.collected].reverse(), date, thresholds: { match: MATCH_THRESHOLD, review: REVIEW_THRESHOLD }, catalogStale };
  if (!channel || !date) return { ...base, prevDate: null, gapDays: null, rows: [], diff: diffSnapshots(null, []) };
  const curr = dailyRanking(world, channel.id, date);
  const prevDate = previousDate(s.collected, date);
  const prev = prevDate ? dailyRanking(world, channel.id, prevDate) : null;
  const before = rankIndex(prev ?? []);
  const catalog = ourCatalog(world);
  const watched = new Set(s.watchlist.map((w) => w.itemId));
  const rows: SnapshotRow[] = curr.map((r) => {
    const p = before.get(r.itemId) ?? null;
    return {
      ...r,
      prevRank: p,
      delta: p === null ? null : p - r.rank,
      isNew: prev !== null && p === null,
      match: matchToCatalog(r.name, catalog),
      watched: watched.has(r.itemId),
    };
  });
  return { ...base, prevDate, gapDays: prevDate ? daysBetween(prevDate, date) : null, rows, diff: diffSnapshots(prev, curr) };
}

/** 관심 항목마다 채널별 순위·이전 수집일 대비 변동. date 가 null 이면 모두 순위 밖. */
export function watchRows(world: ScenarioWorld, s: MwState, date: string | null): WatchRow[] {
  const channels = externalChannels(world);
  const catalog = ourCatalog(world);
  const prevDate = date ? previousDate(s.collected, date) : null;
  const today = new Map(channels.map((c): [string, Map<string, number>] => [c.id, rankIndex(date ? dailyRanking(world, c.id, date) : [])]));
  const before = new Map(channels.map((c): [string, Map<string, number>] => [c.id, rankIndex(prevDate ? dailyRanking(world, c.id, prevDate) : [])]));
  return s.watchlist.map((w) => ({
    ...w,
    match: matchToCatalog(w.name, catalog),
    ranks: channels.map((c) => {
      const rank = today.get(c.id)?.get(w.itemId) ?? null;
      const prevRank = before.get(c.id)?.get(w.itemId) ?? null;
      return { channelId: c.id, rank, prevRank, delta: rank !== null && prevRank !== null ? prevRank - rank : null };
    }),
  }));
}

export function watchView(world: ScenarioWorld, s: MwState): WatchData {
  const date = latestCollected(s);
  return { channels: externalChannels(world), date, items: watchRows(world, s, date), limit: WATCH_LIMIT };
}
