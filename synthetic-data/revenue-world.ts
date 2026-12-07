import { createRandom, hashSeed, type Random } from './prng';
import { contentName, GENRES, managerName, REGIONS, studioName, type Genre, type Region } from './names';
import type { Scenario } from './scenarios';
import { addDays, dateRange, daysBetween, DEFAULT_END_DATE, type CampaignKind } from './world';

/**
 * 거래액 데모 전용 가상 세계. 공용 세계(generateWorld)와 따로 만든다.
 * 양과 분포는 이 데모에서 정한 값이며 실제 수치와 무관하다.
 */
export const WORLD_DAYS = 730;
export const PARTNER_COUNT = 8;
export const CONTENT_COUNT = 20;
export const MANAGER_COUNT = 4;
export const RA_GENRES: readonly Genre[] = GENRES.slice(0, 6);
export const CHANNEL_IDS = ['ch-dom', 'ch-intl'] as const;
export type ChannelId = (typeof CHANNEL_IDS)[number];
/** 결제수단 id. 알파벳 순서라 생성한 행이 그대로 정렬돼 있다. */
export const PAYMENT_IDS = ['pm-bank', 'pm-card', 'pm-voucher', 'pm-wallet'] as const;
export type PaymentId = (typeof PAYMENT_IDS)[number];
/** 결제수단을 고르는 가중치(이 데모에서 정한 값). */
const PAYMENT_WEIGHTS: Record<PaymentId, number> = { 'pm-bank': 0.15, 'pm-card': 0.5, 'pm-voucher': 0.1, 'pm-wallet': 0.25 };
/** 이상치 날짜: 끝 날짜에서 offset 일 전, 그날 모든 행의 금액에 factor 를 곱한다(이 데모에서 정한 값). */
export const ANOMALY_DAYS = [
  { offset: 11, factor: 3 },
  { offset: 200, factor: 0.25 },
  { offset: 420, factor: 2.8 },
] as const;
/** 요일 계수(일요일부터). */
const WEEKDAY = [1.15, 0.92, 0.9, 0.93, 0.97, 1.05, 1.2];
const KINDS: readonly CampaignKind[] = ['coupon', 'reward', 'featured'];

export interface RvManager { id: string; name: string }
export interface RvPartner { id: string; name: string; country: Region; managerId: string }
export interface RvContent { id: string; name: string; partnerId: string; genre: Genre; releaseDate: string }
export interface RvCampaign { id: string; contentId: string; channelId: ChannelId; kind: CampaignKind; start: string; end: string; boost: number }
export interface RvFact {
  date: string;
  contentId: string;
  channelId: ChannelId;
  paymentId: PaymentId;
  /** 오류 시나리오에서는 NaN 이 섞인다. */
  amount: number;
  units: number;
  buyers: number;
  cancelAmount: number;
}
export interface RevenueWorld {
  seed: number;
  scenario: Scenario;
  startDate: string;
  endDate: string;
  managers: RvManager[];
  partners: RvPartner[];
  contents: RvContent[];
  campaigns: RvCampaign[];
  facts: RvFact[];
}

const pad3 = (n: number) => String(n).padStart(3, '0');

function weightedPayment(rng: Random, exclude: PaymentId | null): PaymentId {
  const ids = PAYMENT_IDS.filter((p) => p !== exclude);
  const total = ids.reduce((s, p) => s + PAYMENT_WEIGHTS[p], 0);
  let roll = rng.next() * total;
  for (const p of ids) {
    roll -= PAYMENT_WEIGHTS[p];
    if (roll < 0) return p;
  }
  return ids[ids.length - 1];
}

function makeCampaigns(rng: Random, contents: readonly RvContent[], startDate: string, endDate: string): RvCampaign[] {
  type Draft = Omit<RvCampaign, 'id'>;
  // 측정 결과가 꼭 보이도록 앞 두 콘텐츠에 최근 기간 프로모션을 하나씩(국내·해외) 고정으로 넣는다.
  const drafts: Draft[] = [
    { contentId: contents[0].id, channelId: 'ch-dom', kind: 'coupon', start: addDays(endDate, -30), end: addDays(endDate, -24), boost: 1.6 },
    { contentId: contents[1].id, channelId: 'ch-intl', kind: 'featured', start: addDays(endDate, -26), end: addDays(endDate, -20), boost: 1.5 },
  ];
  const overlaps = (d: Draft) => drafts.some((x) => x.contentId === d.contentId && x.channelId === d.channelId && !(d.end < x.start || x.end < d.start));
  for (const c of contents) {
    const first = addDays(c.releaseDate > startDate ? c.releaseDate : startDate, 14);
    const last = addDays(endDate, -20);
    const span = daysBetween(first, last);
    if (span < 30) continue;
    const count = rng.int(0, 2);
    for (let k = 0; k < count; k++) {
      for (let attempt = 0; attempt < 10; attempt++) {
        const start = addDays(first, rng.int(0, span - 14));
        const d: Draft = { contentId: c.id, channelId: rng.pick(CHANNEL_IDS), kind: rng.pick(KINDS), start, end: addDays(start, rng.int(5, 14) - 1), boost: rng.float(1.2, 1.8) };
        if (!overlaps(d)) {
          drafts.push(d);
          break;
        }
      }
    }
  }
  return drafts
    .sort((a, b) => a.start.localeCompare(b.start) || a.contentId.localeCompare(b.contentId) || a.channelId.localeCompare(b.channelId))
    .map((d, i) => ({ id: `cmp-${pad3(i + 1)}`, ...d }));
}

export function generateRevenueWorld(seed: number, endDate: string = DEFAULT_END_DATE): RevenueWorld {
  const startDate = addDays(endDate, -(WORLD_DAYS - 1));
  const root = createRandom(hashSeed(seed, 'revenue-analytics'));
  const rp = root.fork('partners');
  const rc = root.fork('contents');
  const rk = root.fork('campaigns');
  const rf = root.fork('facts');

  const managers: RvManager[] = Array.from({ length: MANAGER_COUNT }, (_, i) => ({ id: `mgr-${i + 1}`, name: managerName(i) }));
  // 앞 다섯 파트너가 국가 5개를 하나씩 맡는다.
  const countries = rp.shuffle(REGIONS);
  const studios = new Set<string>();
  const partners: RvPartner[] = Array.from({ length: PARTNER_COUNT }, (_, i) => ({
    id: `ptn-${pad3(i + 1)}`,
    name: studioName(rp, studios),
    country: i < countries.length ? countries[i] : rp.pick(REGIONS),
    managerId: managers[i % MANAGER_COUNT].id,
  }));
  // 앞 여섯 콘텐츠가 장르 6개를, 앞 여덟 콘텐츠가 파트너 8곳을 하나씩 맡는다. 마지막 두 콘텐츠는 최근 공개.
  const genres = rc.shuffle(RA_GENRES);
  const titles = new Set<string>();
  const contents: RvContent[] = Array.from({ length: CONTENT_COUNT }, (_, i) => ({
    id: `ttl-${pad3(i + 1)}`,
    name: contentName(rc, titles),
    partnerId: i < PARTNER_COUNT ? partners[i].id : rc.pick(partners).id,
    genre: i < genres.length ? genres[i] : rc.pick(RA_GENRES),
    releaseDate: i >= CONTENT_COUNT - 2 ? addDays(endDate, -rc.int(20, 45)) : addDays(startDate, rc.int(-400, 300)),
  }));
  const campaigns = makeCampaigns(rk, contents, startDate, endDate);

  const boostOf = new Map<string, RvCampaign[]>();
  for (const c of campaigns) boostOf.set(`${c.contentId}|${c.channelId}`, [...(boostOf.get(`${c.contentId}|${c.channelId}`) ?? []), c]);
  const anomaly = new Map<string, number>(ANOMALY_DAYS.map((a) => [addDays(endDate, -a.offset), a.factor]));
  const base = contents.map(() => Math.exp(rf.normal(9.2, 0.6)));
  const slope = contents.map(() => rf.float(-0.0004, 0.0008));
  const price = contents.map(() => rf.int(900, 2400));

  const facts: RvFact[] = [];
  for (const date of dateRange(startDate, endDate)) {
    const day = WEEKDAY[new Date(`${date}T00:00:00Z`).getUTCDay()] * (anomaly.get(date) ?? 1);
    const t = daysBetween(startDate, date);
    contents.forEach((c, ci) => {
      if (date < c.releaseDate) return;
      // 공개 직후 높고 45일 정도에 걸쳐 내려앉는 모양 × 콘텐츠별 완만한 추세
      const life = 0.6 + 1.4 * Math.exp(-daysBetween(c.releaseDate, date) / 45);
      const trend = Math.max(0.3, 1 + slope[ci] * t);
      for (const ch of CHANNEL_IDS) {
        const boost = (boostOf.get(`${c.id}|${ch}`) ?? []).find((k) => date >= k.start && date <= k.end)?.boost ?? 1;
        const total = base[ci] * (ch === 'ch-intl' ? 0.45 : 1) * life * trend * day * boost * Math.exp(rf.normal(0, 0.18));
        const first = weightedPayment(rf, null);
        const second = rf.chance(0.8) ? weightedPayment(rf, first) : null;
        const cut = second ? rf.float(0.15, 0.4) : 0;
        const parts = new Map<PaymentId, number>([[first, 1 - cut]]);
        if (second) parts.set(second, cut);
        for (const pm of PAYMENT_IDS) {
          const share = parts.get(pm);
          if (share === undefined) continue;
          const amount = Math.max(1, Math.round(total * share));
          const units = Math.max(1, Math.round(amount / price[ci]));
          const buyers = Math.max(1, Math.min(units, Math.round(units * rf.float(0.75, 1))));
          const cancelAmount = rf.chance(0.08) ? Math.round(amount * rf.float(0.05, 0.3)) : 0;
          facts.push({ date, contentId: c.id, channelId: ch, paymentId: pm, amount, units, buyers, cancelAmount });
        }
      }
    });
  }
  return { seed, scenario: 'normal', startDate, endDate, managers, partners, contents, campaigns, facts };
}

/** 시나리오 적용. 오류: 행의 3% 를 빼고, 2% 를 두 번 넣고, 1% 의 금액을 NaN 으로 만든다(이 데모에서 정한 비율). */
export function applyRevenueScenario(world: RevenueWorld, scenario: Scenario): RevenueWorld {
  if (scenario === 'normal') {
    return { ...world, scenario, managers: [...world.managers], partners: [...world.partners], contents: [...world.contents], campaigns: [...world.campaigns], facts: [...world.facts] };
  }
  if (scenario === 'empty') return { ...world, scenario, partners: [], contents: [], campaigns: [], facts: [] };
  const rng = createRandom(hashSeed(world.seed, 'revenue-scenario-error'));
  const facts: RvFact[] = [];
  for (const f of world.facts) {
    const roll = rng.next();
    if (roll < 0.03) continue;
    if (roll < 0.05) facts.push(f, { ...f });
    else if (roll < 0.06) facts.push({ ...f, amount: Number.NaN });
    else facts.push(f);
  }
  return { ...world, scenario, facts };
}

export function revenueWorld(seed: number, scenario: Scenario): RevenueWorld {
  return applyRevenueScenario(generateRevenueWorld(seed), scenario);
}
