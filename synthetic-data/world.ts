import { createRandom, type Random } from './prng';
import { demoEmail, GENRES, contentName, managerName, MARKET_NAMES, REGIONS, slug, studioName, type Genre, type Region } from './names';

export const STAGES = ['discovery', 'contract', 'preregister', 'launched', 'live', 'ended'] as const;
export type Stage = (typeof STAGES)[number];
export type CampaignKind = 'coupon' | 'reward' | 'featured';

/** 가상 유통 채널. isHome = 우리 채널. */
export interface Market { id: string; name: string; isHome: boolean }
export interface Manager { id: string; name: string; email: string }
export interface Partner { id: string; name: string; region: Region; email: string; managerId: string; since: string }
export interface Title {
  id: string;
  name: string;
  partnerId: string;
  genre: Genre;
  releaseDate: string;
  closeDate: string | null;
  stage: Stage;
  marketIds: string[];
}
export interface DailyMetric { date: string; titleId: string; marketId: string; revenue: number; downloads: number }
export interface Campaign { id: string; titleId: string; marketId: string; kind: CampaignKind; start: string; end: string; boost: number }
export interface DemoEvent { id: string; date: string; source: 'news' | 'meeting'; titleId: string; text: string; mentionedDate: string }
export interface DemoWorld {
  seed: number;
  startDate: string;
  endDate: string;
  markets: Market[];
  managers: Manager[];
  partners: Partner[];
  titles: Title[];
  metrics: DailyMetric[];
  campaigns: Campaign[];
  events: DemoEvent[];
}
export interface WorldOptions {
  seed: number;
  endDate?: string;
  days?: number;
  partnerCount?: number;
  managerCount?: number;
  /** (콘텐츠, 채널, 일) 마다 급등이 일어날 확률. 기본 SPIKE_PROBABILITY. 0 이면 급등 없음(테스트·비교용). */
  spikeProbability?: number;
}

export const DEFAULT_END_DATE = '2026-06-30';
/** 일별 급등 확률(임의값). 급등 배수는 1.5~3배. */
export const SPIKE_PROBABILITY = 0.01;
const DAY_MS = 86_400_000;
const pad3 = (n: number) => String(n).padStart(3, '0');

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

function stageFor(release: string, close: string | null, today: string, rng: Random): Stage {
  const d = daysBetween(release, today);
  if (d < 0) return d < -60 ? rng.pick(['discovery', 'contract'] as const) : 'preregister';
  if (close && daysBetween(close, today) >= 0) return 'ended';
  return d <= 14 ? 'launched' : 'live';
}

function positiveInt(name: string, v: number): number {
  if (!Number.isInteger(v) || v < 1) throw new RangeError(`${name} 는 1 이상의 정수여야 합니다: ${v}`);
  return v;
}

/**
 * 공용 가상 세계 생성기. 모든 분포 파라미터는 임의로 정한 값이며 실제 데이터와 무관하다(README 참조).
 */
export function generateWorld(opts: WorldOptions): DemoWorld {
  const endDate = opts.endDate ?? DEFAULT_END_DATE;
  const days = positiveInt('days', opts.days ?? 90);
  const managerCount = positiveInt('managerCount', opts.managerCount ?? 4);
  const partnerCount = positiveInt('partnerCount', opts.partnerCount ?? 12);
  const spikeProbability = opts.spikeProbability ?? SPIKE_PROBABILITY;
  if (!(spikeProbability >= 0 && spikeProbability <= 1)) throw new RangeError(`spikeProbability 는 0~1 이어야 합니다: ${spikeProbability}`);
  const startDate = addDays(endDate, -(days - 1));
  const root = createRandom(opts.seed);

  const markets: Market[] = MARKET_NAMES.map((name, i) => ({ id: `mkt-${i + 1}`, name, isHome: i === 0 }));
  const managers: Manager[] = Array.from({ length: managerCount }, (_, i) => {
    const name = managerName(i);
    return { id: `mgr-${i + 1}`, name, email: demoEmail(name) };
  });

  const pr = root.fork('partners');
  const usedStudios = new Set<string>();
  const partners: Partner[] = Array.from({ length: partnerCount }, (_, i) => {
    const name = studioName(pr, usedStudios);
    return {
      id: `ptn-${pad3(i + 1)}`,
      name,
      region: pr.pick(REGIONS),
      email: demoEmail(slug(name)),
      managerId: pr.pick(managers).id,
      since: addDays(startDate, -pr.int(30, 900)),
    };
  });

  const tr = root.fork('titles');
  const usedContentNames = new Set<string>();
  const titles: Title[] = [];
  for (const p of partners) {
    const count = tr.int(1, 3);
    for (let k = 0; k < count; k++) {
      // 기간 끝 이후 60일을 넘는 공개 예정 콘텐츠도 만들어 discovery·contract 단계가 나오게 한다.
      const releaseDate = addDays(startDate, tr.int(-120, days + 150));
      const closeDate = tr.chance(0.1) ? addDays(releaseDate, tr.int(30, 120)) : null;
      const extra = tr.shuffle(markets.slice(1)).slice(0, tr.int(0, markets.length - 1));
      titles.push({
        id: `ttl-${pad3(titles.length + 1)}`,
        name: contentName(tr, usedContentNames),
        partnerId: p.id,
        genre: tr.pick(GENRES),
        releaseDate,
        closeDate,
        stage: stageFor(releaseDate, closeDate, endDate, tr),
        marketIds: [markets[0].id, ...extra.map((m) => m.id)],
      });
    }
  }

  const cr = root.fork('campaigns');
  const campaigns: Campaign[] = [];
  for (const t of titles) {
    if (t.releaseDate > endDate || !cr.chance(0.35)) continue;
    const from = t.releaseDate > startDate ? t.releaseDate : startDate;
    const span = daysBetween(from, endDate);
    if (span < 10) continue;
    const start = addDays(from, cr.int(0, span - 10));
    const marketId = cr.pick(t.marketIds);
    const kind = cr.pick(['coupon', 'reward', 'featured'] as const);
    const plannedEnd = addDays(start, cr.int(6, 9));
    const boost = Math.round(cr.float(1.2, 1.8) * 100) / 100;
    // 서비스 종료 후에는 캠페인을 열지 않고, 종료일을 넘는 기간은 잘라낸다.
    if (t.closeDate && start > t.closeDate) continue;
    const end = t.closeDate && plannedEnd > t.closeDate ? t.closeDate : plannedEnd;
    campaigns.push({ id: `cmp-${pad3(campaigns.length + 1)}`, titleId: t.id, marketId, kind, start, end, boost });
  }

  const mr = root.fork('metrics');
  // 급등은 전용 난수 흐름을 써서 다른 흐름(기준값·노이즈 등)을 바꾸지 않는다.
  const sr = root.fork('spikes');
  const metrics: DailyMetric[] = [];
  const dates = dateRange(startDate, endDate);
  for (const t of titles) {
    for (const marketId of t.marketIds) {
      const base = Math.exp(mr.normal(7, 0.9));
      const downloadRatio = mr.float(0.02, 0.2);
      for (const date of dates) {
        if (date < t.releaseDate) continue;
        if (t.closeDate && date > t.closeDate) continue;
        const age = daysBetween(t.releaseDate, date);
        const decay = 0.35 + 0.65 * Math.exp(-age / 45);
        const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
        const weekly = 1 + 0.15 * Math.sin((2 * Math.PI * weekday) / 7);
        const noise = Math.max(0.2, mr.normal(1, 0.12));
        const campaign = campaigns.find((c) => c.titleId === t.id && c.marketId === marketId && date >= c.start && date <= c.end);
        const spike = sr.chance(spikeProbability) ? sr.float(1.5, 3) : 1;
        const revenue = Math.round(base * decay * weekly * noise * spike * (campaign?.boost ?? 1));
        metrics.push({ date, titleId: t.id, marketId, revenue, downloads: Math.max(0, Math.round(revenue * downloadRatio)) });
      }
    }
  }

  const er = root.fork('events');
  const events: DemoEvent[] = [];
  for (const t of titles) {
    if (!er.chance(0.6)) continue;
    const partner = partners.find((p) => p.id === t.partnerId)!;
    const manager = managers.find((m) => m.id === partner.managerId)!;
    const source = er.pick(['news', 'meeting'] as const);
    const text =
      source === 'news'
        ? `[가상 뉴스] ${partner.name}의 신규 콘텐츠 ${t.name}(${t.genre}), ${t.releaseDate} 공개 예정`
        : `[가상 회의록] ${t.name} 공개 일정 공유: ${t.releaseDate} 오픈 목표, 담당 ${manager.name}`;
    const date = addDays(t.releaseDate, -er.int(7, 45));
    if (date > endDate) continue; // 아직 일어나지 않은 소식·회의는 만들지 않는다.
    events.push({ id: `evt-${pad3(events.length + 1)}`, date, source, titleId: t.id, text, mentionedDate: t.releaseDate });
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  return { seed: opts.seed, startDate, endDate, markets, managers, partners, titles, metrics, campaigns, events };
}
