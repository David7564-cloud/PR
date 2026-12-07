import { createRandom, hashSeed, type Random } from './prng';
import { contentName, GENRES, managerName, REGIONS, slug, studioName, type Genre, type Region } from './names';
import type { Scenario } from './scenarios';
import { addDays, DEFAULT_END_DATE } from './world';

/**
 * 출시 캘린더 데모 전용 가상 세계. 공용 세계(generateWorld)는 다른 데모가 쓰므로 바꾸지 않고 따로 만든다.
 * 양과 분포는 이 데모에서 정한 값이며 실제 수치와 무관하다.
 */
export const RELEASE_COUNT = 30;
export const UPDATE_COUNT = 10;
export const LW_PARTNER_COUNT = 8;
export const LW_MANAGER_COUNT = 4;
/** 원천마다 소식 수와 그중 기존 카드와 겹치는 수. */
export const FEED_PER_SOURCE = 8;
export const FEED_OVERLAP = 3;
/** 카드 날짜는 오늘 앞뒤 이 일수 안. */
export const DATE_SPAN = 180;

export const KINDS = ['release', 'update'] as const;
export type Kind = (typeof KINDS)[number];
export const GRADES = ['s', 'a', 'b', 'c', 'd'] as const;
export type Grade = (typeof GRADES)[number];
export const AGE_RATINGS = ['all', '12', '15', '18'] as const;
export type AgeRating = (typeof AGE_RATINGS)[number];
/** 협업 상태(판단): 미판단·검토·진행·완료·협업 안 함. */
export const COLLABS = ['undecided', 'review', 'active', 'done', 'none'] as const;
export type Collab = (typeof COLLABS)[number];
/** 지원 항목(요청): 선공개·추천 노출·배너·쿠폰. */
export const SUPPORTS = ['early-access', 'highlight', 'banner', 'coupon'] as const;
export type Support = (typeof SUPPORTS)[number];
/** 자동수집 원천: 가상 스토어 공개 예정 목록·가상 뉴스·가상 회의록. */
export const FEED_SOURCES = ['store', 'news', 'meeting'] as const;
export type FeedSource = (typeof FEED_SOURCES)[number];
/** 출처(사실): 직접 등록 또는 자동수집 원천. */
export const CARD_SOURCES = ['manual', ...FEED_SOURCES] as const;
export type CardSource = (typeof CARD_SOURCES)[number];
/** 기본 사용자 정의 필드(선택형)의 선택지. */
export const PLATFORMS = ['Mobile', 'PC', 'Tablet'] as const;

export interface LwManager { id: string; name: string }
export interface LwPartner { id: string; name: string; country: Region; managerId: string }
export interface LwContent {
  id: string;
  kind: Kind;
  title: string;
  /** 다른 이름(개발 중 이름 등). 회의록 소식이 이 이름으로 부른다. */
  aliases: string[];
  productId: string;
  link: string;
  partnerId: string;
  /** 비어 있으면 담당 미정. */
  managerId: string;
  genre: Genre;
  grade: Grade | '';
  ageRating: AgeRating | '';
  /** 공개 예정일. 비어 있으면 날짜 미정. */
  date: string;
  /** 선공개 시작일. 비어 있으면 없음. */
  earlyDate: string;
  source: CardSource;
  collab: Collab;
  /** 협업 상태가 지금 값이 된 날. */
  statusSince: string;
  supports: Support[];
  platform: string;
}
export interface LwFeedItem { id: string; date: string; source: FeedSource; text: string; contentId: string | null }
export interface LaunchWorld {
  seed: number;
  scenario: Scenario;
  today: string;
  managers: LwManager[];
  partners: LwPartner[];
  contents: LwContent[];
  feed: LwFeedItem[];
}

const pad3 = (n: number) => String(n).padStart(3, '0');
/** 가상 스토어 경로. 호스트가 없는 상대 경로라 실제 주소로 보이지 않는다. */
export const linkOf = (title: string) => `vstore/${slug(title)}`;

/**
 * 분포 조건을 시드와 무관하게 맞추는 고정 카드 8장(이 데모에서 정한 값).
 * offset 은 오늘 기준 공개 예정일(null = 날짜 미정), early 는 선공개 시작일, since 는 협업 상태가 그 값이 된 지 며칠.
 */
interface Pin {
  kind: Kind;
  collab: Collab;
  offset: number | null;
  early: number | null;
  productId: boolean;
  link: boolean;
  supports: Support[];
  source: CardSource;
  since: number;
  alias: boolean;
}
const PINS: readonly Pin[] = [
  { kind: 'release', collab: 'undecided', offset: 5, early: null, productId: true, link: true, supports: [], source: 'store', since: 2, alias: false },
  { kind: 'release', collab: 'review', offset: -3, early: null, productId: true, link: true, supports: ['banner'], source: 'news', since: 20, alias: false },
  { kind: 'release', collab: 'active', offset: 20, early: 10, productId: true, link: false, supports: [], source: 'manual', since: 3, alias: false },
  { kind: 'release', collab: 'active', offset: 40, early: null, productId: false, link: false, supports: ['highlight'], source: 'manual', since: 5, alias: false },
  { kind: 'release', collab: 'review', offset: null, early: null, productId: false, link: false, supports: [], source: 'meeting', since: 4, alias: true },
  { kind: 'release', collab: 'done', offset: -60, early: -70, productId: true, link: true, supports: ['early-access', 'banner'], source: 'manual', since: 30, alias: false },
  { kind: 'update', collab: 'none', offset: 15, early: null, productId: true, link: false, supports: [], source: 'store', since: 6, alias: false },
  { kind: 'update', collab: 'undecided', offset: -10, early: null, productId: true, link: false, supports: [], source: 'store', since: 1, alias: false },
];
/** 무작위 카드의 협업 상태 주머니(이 데모에서 정한 비율). */
const COLLAB_BAG: readonly Collab[] = ['undecided', 'undecided', 'review', 'review', 'active', 'active', 'done', 'none'];

const SUPPORTS_ORDER: readonly Support[] = SUPPORTS;
const GRADE_LIST: readonly Grade[] = GRADES;
const AGE_LIST: readonly AgeRating[] = AGE_RATINGS;
const CARD_SOURCE_LIST: readonly CardSource[] = CARD_SOURCES;

function makeContents(rng: Random, today: string, partners: readonly LwPartner[]): LwContent[] {
  const used = new Set<string>();
  const pidBase = rng.int(1000, 8000);
  const total = RELEASE_COUNT + UPDATE_COUNT;
  const out: LwContent[] = [];
  for (let i = 0; i < total; i++) {
    const pin: Pin | undefined = PINS[i];
    // 고정 카드 뒤의 무작위 카드는 종류 수(신규 30, 업데이트 10)를 맞춘다.
    const pinnedUpdates = PINS.filter((p) => p.kind === 'update').length;
    const kind: Kind = pin ? pin.kind : i - PINS.length < UPDATE_COUNT - pinnedUpdates ? 'update' : 'release';
    const title = contentName(rng, used);
    const partner = partners[i % partners.length];
    const offset = pin ? pin.offset : rng.chance(0.08) ? null : rng.int(-DATE_SPAN, DATE_SPAN);
    const date = offset === null ? '' : addDays(today, offset);
    const early = pin ? (pin.early === null ? '' : addDays(today, pin.early)) : date && rng.chance(0.2) ? addDays(date, -rng.int(3, 14)) : '';
    const hasPid = pin ? pin.productId : rng.chance(0.75);
    const hasLink = pin ? pin.link : hasPid && rng.chance(0.4);
    const collab = pin ? pin.collab : rng.pick(COLLAB_BAG);
    const supports = pin ? [...pin.supports] : SUPPORTS_ORDER.filter(() => rng.chance(0.25));
    const hasAlias = pin ? pin.alias : rng.chance(0.25);
    out.push({
      id: `cnt-${pad3(i + 1)}`,
      kind,
      title,
      aliases: hasAlias ? [contentName(rng, used)] : [],
      productId: hasPid ? `pid-${pidBase + i}` : '',
      link: hasLink ? linkOf(title) : '',
      partnerId: partner.id,
      managerId: !pin && rng.chance(0.1) ? '' : partner.managerId,
      genre: GENRES[i % GENRES.length],
      grade: pin || rng.chance(0.85) ? rng.pick(GRADE_LIST) : '',
      ageRating: rng.chance(0.9) ? rng.pick(AGE_LIST) : '',
      date,
      earlyDate: early,
      source: pin ? pin.source : rng.pick(CARD_SOURCE_LIST),
      collab,
      statusSince: addDays(today, -(pin ? pin.since : rng.int(0, 40))),
      supports,
      platform: rng.chance(0.7) ? rng.pick(PLATFORMS) : '',
    });
  }
  return out;
}

/** 원천별 문장. 새 소식의 문장 형식은 추출 규칙(extract.ts)이 읽는 형식과 같다. */
function storeText(title: string, kind: Kind, partner: string, date: string, pid: string, link: string): string {
  return `[가상 스토어 목록] ${title}${kind === 'update' ? ' 업데이트' : ''} · ${partner} · 공개 예정 ${date} · 상품 ID ${pid} · 링크 ${link}`;
}
function newsText(title: string, partner: string, date: string, link: string): string {
  return `[가상 뉴스] ${partner}의 신규 콘텐츠 ${title}, ${date} 공개 예정${link ? ` · 링크 ${link}` : ''}`;
}
function meetingText(name: string, date: string, manager: string): string {
  return `[가상 회의록] ${name} 공개 일정 공유: ${date} 오픈 목표, 담당 ${manager}`;
}

function makeFeed(rng: Random, today: string, contents: readonly LwContent[], partners: readonly LwPartner[], managers: readonly LwManager[]): Omit<LwFeedItem, 'id'>[] {
  const partnerName = (id: string) => partners.find((p) => p.id === id)?.name ?? '';
  const managerOf = (c: LwContent) => managers.find((m) => m.id === c.managerId)?.name ?? managers[0].name;
  // 날짜가 있는 카드만 겹치게 한다(소식에는 날짜가 있어야 한다). 날짜 미정 카드는 회의록에서 별칭으로만 겹친다.
  const dated = contents.filter((c) => c.date !== '');
  const storePick = rng.shuffle(dated.filter((c) => c.productId && !c.link)).slice(0, FEED_OVERLAP);
  const newsPick = rng.shuffle(dated.filter((c) => c.link)).slice(0, FEED_OVERLAP);
  const withAlias = rng.shuffle(contents.filter((c) => c.aliases.length > 0));
  const meetingPick = [...withAlias, ...rng.shuffle(dated.filter((c) => c.aliases.length === 0))].slice(0, FEED_OVERLAP);
  const used = new Set<string>(contents.flatMap((c) => [c.title, ...c.aliases]));
  const out: Omit<LwFeedItem, 'id'>[] = [];
  for (const source of FEED_SOURCES) {
    const picks = source === 'store' ? storePick : source === 'news' ? newsPick : meetingPick;
    picks.forEach((c, k) => {
      const date = c.date || addDays(today, rng.int(20, 90));
      const text =
        source === 'store'
          ? storeText(c.title, c.kind, partnerName(c.partnerId), date, c.productId, linkOf(c.title))
          : source === 'news'
            ? newsText(c.title, partnerName(c.partnerId), date, c.link)
            : meetingText(c.aliases[0] ?? c.title, date, managerOf(c));
      out.push({ date: addDays(today, -(20 - k)), source, text, contentId: c.id });
    });
    for (let j = 0; j < FEED_PER_SOURCE - picks.length; j++) {
      const title = contentName(rng, used);
      const partner = rng.pick(partners).name;
      const date = addDays(today, rng.int(10, 120));
      const kind: Kind = rng.chance(0.25) ? 'update' : 'release';
      const text =
        source === 'store'
          ? storeText(title, kind, partner, date, `pid-${9000 + out.length}`, linkOf(title))
          : source === 'news'
            ? newsText(title, partner, date, rng.chance(0.5) ? linkOf(title) : '')
            : meetingText(title, date, rng.pick(managers).name);
      out.push({ date: addDays(today, -(12 - j)), source, text, contentId: null });
    }
  }
  return out;
}

export function generateLaunchWorld(seed: number, today: string = DEFAULT_END_DATE): LaunchWorld {
  const root = createRandom(hashSeed(seed, 'launch-calendar'));
  const rp = root.fork('partners');
  const rc = root.fork('contents');
  const rf = root.fork('feed');
  const managers: LwManager[] = Array.from({ length: LW_MANAGER_COUNT }, (_, i) => ({ id: `mgr-${i + 1}`, name: managerName(i) }));
  // 앞 다섯 파트너가 국가 5개를 하나씩 맡는다.
  const countries = rp.shuffle(REGIONS);
  const studios = new Set<string>();
  const partners: LwPartner[] = Array.from({ length: LW_PARTNER_COUNT }, (_, i) => ({
    id: `ptn-${pad3(i + 1)}`,
    name: studioName(rp, studios),
    country: i < countries.length ? countries[i] : rp.pick(REGIONS),
    managerId: managers[i % LW_MANAGER_COUNT].id,
  }));
  const contents = makeContents(rc, today, partners);
  const feed = makeFeed(rf, today, contents, partners, managers).map((f, i) => ({ id: `feed-${pad3(i + 1)}`, ...f }));
  return { seed, scenario: 'normal', today, managers, partners, contents, feed };
}

const DATE_IN_TEXT = /\d{4}-\d{2}-\d{2}/;

/**
 * 시나리오 적용. error: 원천마다 새 소식 두 번째는 날짜를 '날짜 미정' 으로, 세 번째는 없는 날짜(13월)로 바꾼다.
 * empty: 파트너·카드·피드를 비운다(담당자는 남긴다).
 */
export function applyLaunchScenario(world: LaunchWorld, scenario: Scenario): LaunchWorld {
  if (scenario === 'normal') return { ...world, scenario };
  if (scenario === 'empty') return { ...world, scenario, partners: [], contents: [], feed: [] };
  const seen = new Map<FeedSource, number>();
  const feed = world.feed.map((f) => {
    if (f.contentId !== null) return f;
    const n = (seen.get(f.source) ?? 0) + 1;
    seen.set(f.source, n);
    if (n === 2) return { ...f, text: f.text.replace(DATE_IN_TEXT, '날짜 미정') };
    if (n === 3) return { ...f, text: f.text.replace(DATE_IN_TEXT, (d) => `${d.slice(0, 4)}-13-01`) };
    return f;
  });
  return { ...world, scenario, feed };
}

export function launchWorld(seed: number, scenario: Scenario): LaunchWorld {
  return applyLaunchScenario(generateLaunchWorld(seed), scenario);
}
