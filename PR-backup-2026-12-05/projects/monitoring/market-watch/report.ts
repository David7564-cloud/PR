import type { ScenarioWorld } from '@synthetic/scenarios';
import { diffSnapshots, previousDate, REPORT_TO, REPORT_TOP, type MwState, type Opportunity, type ReportChannel, type ReportData } from './domain';
import { dailyRanking, externalChannels, ourCatalog } from './generator';
import { matchToCatalog } from './match';

/** date 회차 리포트: 채널별 변동(상위 REPORT_TOP), 우리 채널 미취급 신규 진입, 만들 때 고정한 관심 목록 순위. 발송은 하지 않는다. */
export function buildReport(world: ScenarioWorld, s: MwState, date: string): ReportData {
  const catalog = ourCatalog(world);
  const prevDate = previousDate(s.collected, date);
  const opportunities: Opportunity[] = [];
  const channels: ReportChannel[] = externalChannels(world).map((channel) => {
    const diff = diffSnapshots(prevDate ? dailyRanking(world, channel.id, prevDate) : null, dailyRanking(world, channel.id, date));
    for (const e of diff.newEntries) {
      const m = matchToCatalog(e.name, catalog);
      if (m.judgement === 'not-carried' && e.rank !== null) opportunities.push({ channelId: channel.id, itemId: e.itemId, name: e.name, rank: e.rank, score: m.score });
    }
    return {
      channel,
      prevDate,
      counts: { newEntries: diff.newEntries.length, risers: diff.risers.length, dropouts: diff.dropouts.length },
      newEntries: diff.newEntries.slice(0, REPORT_TOP),
      risers: diff.risers.slice(0, REPORT_TOP),
      dropouts: diff.dropouts.slice(0, REPORT_TOP),
    };
  });
  opportunities.sort((a, b) => a.rank - b.rank || a.channelId.localeCompare(b.channelId));
  return { date, builtAt: s.reports[date], to: REPORT_TO, channels, opportunities: opportunities.slice(0, REPORT_TOP), watch: s.reportWatch?.[date] ?? [] };
}
