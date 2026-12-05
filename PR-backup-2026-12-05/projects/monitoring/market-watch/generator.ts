import type { JobAttempt, JobRun } from '@shared/engine/job-runner';
import { createRandom, type Random } from '@synthetic/prng';
import { CONTENT_THEMES, STUDIO_WORDS } from '@synthetic/names';
import type { ScenarioWorld } from '@synthetic/scenarios';
import { addDays, daysBetween } from '@synthetic/world';
import {
  ATTEMPT_MS, backoffMs, HISTORY_DAYS, JOB_IDS, pad2, pad3, slotTime, TOP_N,
  type Channel, type JobId, type MwState, type RankRow,
} from './domain';
import type { CatalogEntry } from './match';

// 아래 값은 모두 임의로 정한 파라미터다(synthetic-data/README.md 의 Market Watch 절). 실제 랭킹 분포와 무관하다.
export const EXTERNAL_PER_CHANNEL = 140;
export const LOOKALIKES = 4;
const EXTERNAL_RELEASE_BACK = 360;
const TREND_SD = 0.01;
const NOISE_SD = 0.08;
const LAUNCH_BOOST = 2.0;
const LAUNCH_DECAY_DAYS = 10;
const SPIKE_P = 0.005;
const SPIKE_BOOST = 1.2;
const CAMPAIGN_BOOST = 0.9;

/** 외부 채널이 우리 콘텐츠 이름을 조금 다르게 적는 방식(퍼지 매칭 대상). */
export const VARIANTS = ['exact', 'upper', 'glued', 'reordered', 'plus'] as const;
export type Variant = (typeof VARIANTS)[number];

export interface PoolItem {
  id: string;
  name: string;
  /** 우리 콘텐츠면 세계의 콘텐츠 id, 외부 전용·닮은 이름이면 null */
  titleId: string | null;
  releaseDate: string;
  closeDate: string | null;
  base: number;
  trend: number;
  /** 같은 채널의 캠페인 기간 [시작, 끝] */
  campaigns: [string, string][];
}

export function externalChannels(world: ScenarioWorld): Channel[] {
  return world.markets.filter((m) => !m.isHome).map((m) => ({ id: m.id, name: m.name }));
}

/** 우리 채널 카탈로그 = 세계의 모든 콘텐츠(모든 콘텐츠는 우리 채널에 등록되어 있다). */
export function ourCatalog(world: ScenarioWorld): CatalogEntry[] {
  return world.titles.map((t) => ({ id: t.id, name: t.name }));
}

/** 이름 형식 `Project <Theme> NN` 을 표기만 바꾼다. 하이픈을 만들지 않는다(티켓 키 오탐 방지). */
export function displayVariant(name: string, variant: Variant): string {
  const [head = '', theme = '', num = ''] = name.split(' ');
  switch (variant) {
    case 'exact':
      return name;
    case 'upper':
      return name.toUpperCase();
    case 'glued':
      return `${head} ${theme}${num}`;
    case 'reordered':
      return `${theme} ${num} (${head})`;
    case 'plus':
      return `${name} Plus`;
  }
}

/** 파트너 단어 + 콘텐츠 단어(번호 없음). 우리 콘텐츠 이름과 겹치는 토큰이 최대 1개라 유사도가 0.4 를 넘지 않는다. */
function uniqueExternalName(rng: Random, used: Set<string>): string | null {
  for (let k = 0; k < 1000; k++) {
    const name = `${rng.pick(STUDIO_WORDS)} ${rng.pick(CONTENT_THEMES)}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  return null;
}

function buildPool(world: ScenarioWorld, channelId: string): PoolItem[] {
  if (world.scenario === 'empty') return [];
  const rng = createRandom(world.seed).fork(`mw-pool-${channelId}`);
  const days = daysBetween(world.startDate, world.endDate) + 1;
  const release = () => addDays(world.startDate, rng.int(-EXTERNAL_RELEASE_BACK, days - 1));
  const items: PoolItem[] = [];
  for (const t of world.titles) {
    if (!t.marketIds.includes(channelId)) continue;
    items.push({
      id: t.id,
      name: displayVariant(t.name, rng.pick(VARIANTS)),
      titleId: t.id,
      releaseDate: t.releaseDate,
      closeDate: t.closeDate,
      base: rng.normal(0.4, 0.8),
      trend: rng.normal(0, TREND_SD),
      campaigns: world.campaigns.filter((c) => c.titleId === t.id && c.marketId === channelId).map((c): [string, string] => [c.start, c.end]),
    });
  }
  // 닮은 이름: 세계 콘텐츠와 번호만 다르고 세계에도, 앞서 만든 닮은 이름에도 없는 이름 → "확인 필요" 판정 예시.
  const taken = new Set(world.titles.map((t) => t.name));
  rng.shuffle(world.titles).slice(0, LOOKALIKES).forEach((t, i) => {
    const [head, theme, num] = t.name.split(' ');
    let n = Number(num);
    let name = t.name;
    while (taken.has(name)) {
      n = (n % 99) + 1;
      name = `${head} ${theme} ${pad2(n)}`;
    }
    taken.add(name);
    items.push({ id: `look-${channelId}-${pad2(i + 1)}`, name, titleId: null, releaseDate: release(), closeDate: null, base: rng.normal(0, 1), trend: rng.normal(0, TREND_SD), campaigns: [] });
  });
  const used = new Set<string>();
  for (let i = 1; i <= EXTERNAL_PER_CHANNEL; i++) {
    const name = uniqueExternalName(rng, used);
    if (name === null) break;
    items.push({ id: `ext-${channelId}-${pad3(i)}`, name, titleId: null, releaseDate: release(), closeDate: null, base: rng.normal(0, 1), trend: rng.normal(0, TREND_SD), campaigns: [] });
  }
  return items;
}

const pools = new Map<string, PoolItem[]>();
/** 채널의 항목 풀(캐시). 돌려받은 배열을 고치지 않는다. */
export function channelPool(world: ScenarioWorld, channelId: string): PoolItem[] {
  const key = `${world.seed}:${world.scenario}:${world.endDate}:${channelId}`;
  const hit = pools.get(key);
  if (hit) return hit;
  if (pools.size >= 24) pools.clear();
  const pool = buildPool(world, channelId);
  pools.set(key, pool);
  return pool;
}

/**
 * (seed, 채널, 날짜)의 상위 100. 저장하지 않고 매번 계산한다(M1).
 * 점수 = 기본 + 추세·경과일 + 공개 직후 가산 + 캠페인 + 하루 급등 + 노이즈. 동점은 id 순.
 */
export function dailyRanking(world: ScenarioWorld, channelId: string, date: string): RankRow[] {
  const pool = channelPool(world, channelId);
  const rng = createRandom(world.seed).fork(`mw-day-${channelId}-${date}`);
  const elapsed = daysBetween(world.startDate, date);
  const scored: { item: PoolItem; score: number }[] = [];
  for (const item of pool) {
    // 모든 항목이 같은 순서로 난수를 뽑아, 한 항목의 공개 여부가 다른 항목의 값을 흔들지 않게 한다.
    const noise = rng.normal(0, NOISE_SD);
    const spike = rng.chance(SPIKE_P) ? SPIKE_BOOST : 0;
    if (date < item.releaseDate || (item.closeDate !== null && date > item.closeDate)) continue;
    const age = daysBetween(item.releaseDate, date);
    const campaign = item.campaigns.some(([s, e]) => date >= s && date <= e) ? CAMPAIGN_BOOST : 0;
    const score = item.base + item.trend * elapsed + LAUNCH_BOOST * Math.exp(-age / LAUNCH_DECAY_DAYS) + campaign + spike + noise;
    scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  return scored.slice(0, TOP_N).map((x, i) => ({ rank: i + 1, itemId: x.item.id, name: x.item.name }));
}

/** JobRunner + 가상 시계가 남기는 것과 같은 모양의 실행 기록. outcomes = 시도별 성공 여부, 시도 사이 백오프. */
export function syntheticRun(jobId: JobId, slot: string, outcomes: readonly boolean[], error = 'SOURCE_TIMEOUT'): JobRun {
  let t = Date.parse(slotTime(slot, jobId));
  const createdAt = new Date(t).toISOString();
  const attempts: JobAttempt[] = outcomes.map((ok, i) => {
    if (i > 0) t += backoffMs(i);
    const startedAt = new Date(t).toISOString();
    t += ATTEMPT_MS;
    const finishedAt = new Date(t).toISOString();
    return ok ? { n: i + 1, startedAt, finishedAt, ok } : { n: i + 1, startedAt, finishedAt, ok, error };
  });
  return {
    id: `${jobId}-${slot}-seed`,
    jobId,
    label: slot,
    status: outcomes[outcomes.length - 1] ? 'success' : 'failed',
    attempts,
    createdAt,
    finishedAt: new Date(t).toISOString(),
  };
}

/** 미리 채우는 이력의 시도 결과(M8). back = 오늘에서 며칠 전. null = 실행 기록 없음(누락). */
function seededOutcome(scenario: ScenarioWorld['scenario'], jobId: JobId, back: number): boolean[] | null {
  if (scenario !== 'error') return [true];
  if (jobId === 'catalog-sync') return back <= 3 ? null : [false, true];
  if (jobId === 'rank-collect') return back === 5 ? [false, false, false] : back === 3 ? null : [false, true];
  return back === 5 || back === 3 ? null : [true];
}

/** 감시 구간(최근 14일)의 지난 회차 실행 기록. JobRunner 이력처럼 최신순. 빈 시나리오는 없음. */
export function seededRuns(world: ScenarioWorld): Record<JobId, JobRun[]> {
  const out: Record<JobId, JobRun[]> = { 'catalog-sync': [], 'rank-collect': [], 'report-build': [] };
  if (world.scenario === 'empty') return out;
  for (let back = HISTORY_DAYS - 1; back >= 0; back--) {
    const slot = addDays(world.endDate, -back);
    for (const jobId of JOB_IDS) {
      // 가상 시각은 오늘 08:00 에서 시작한다. 오늘 08:00 수집·08:30 리포트 회차는 아직 실행 전이다.
      if (back === 0 && jobId !== 'catalog-sync') continue;
      const outcomes = seededOutcome(world.scenario, jobId, back);
      if (outcomes) out[jobId].unshift(syntheticRun(jobId, slot, outcomes));
    }
  }
  return out;
}

export function initialState(world: ScenarioWorld): MwState {
  const runs = seededRuns(world);
  const succeeded = (jobId: JobId) => runs[jobId].filter((r) => r.status === 'success');
  const since = world.scenario === 'empty' ? null : addDays(world.endDate, -(HISTORY_DAYS - 1));
  return {
    seed: world.seed,
    scenario: world.scenario,
    today: world.endDate,
    clock: slotTime(world.endDate, 'rank-collect'),
    collected: succeeded('rank-collect').map((r) => r.label).sort(),
    reports: Object.fromEntries(succeeded('report-build').map((r): [string, string] => [r.label, r.finishedAt ?? r.createdAt])),
    // 미리 채운 리포트는 관심 목록이 비어 있던 때 만들어졌다(reportWatch 없음 = 빈 목록).
    reportWatch: {},
    since: { 'catalog-sync': since, 'rank-collect': since, 'report-build': since },
    watchlist: [],
  };
}
