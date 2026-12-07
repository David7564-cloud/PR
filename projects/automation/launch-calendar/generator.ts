import { contentName, studioName } from '@synthetic/names';
import { createRandom, hashSeed, type Random } from '@synthetic/prng';
import { COLLABS, GRADES, linkOf, PLATFORMS, type LaunchWorld } from '@synthetic/launch-world';
import { addDays } from '@synthetic/world';
import { pad3, STATE_VERSION, valueText, type Card, type FeedItem, type FeedSource, type FieldDef, type HistoryEntry, type LcState } from './domain';
import { seedRuns } from './jobs';

/** 기본 사용자 정의 필드 1개(선택형). */
export const DEFAULT_FIELDS: readonly FieldDef[] = [{ id: 'fld-001', name: 'Platform', type: 'select', options: [...PLATFORMS], hidden: false }];

/** 데모 "오늘" 오전 9시(UTC). 처음 상태의 시각과 잡 가상 시계의 시작점. */
export const clockOf = (day: string): string => `${day}T09:00:00.000Z`;

export function cardsFromWorld(world: LaunchWorld): Card[] {
  const partners = new Map(world.partners.map((p) => [p.id, p]));
  const managers = new Map(world.managers.map((m) => [m.id, m.name]));
  const at = clockOf(world.today);
  return world.contents.map((c, i): Card => {
    const p = partners.get(c.partnerId);
    return {
      id: `card-${pad3(i + 1)}`,
      kind: c.kind,
      title: c.title,
      aliases: [...c.aliases],
      productId: c.productId,
      link: c.link,
      partner: p?.name ?? '',
      country: p?.country ?? '',
      owner: managers.get(c.managerId) ?? '',
      genre: c.genre,
      grade: c.grade,
      ageRating: c.ageRating,
      date: c.date,
      earlyDate: c.earlyDate,
      source: c.source,
      collab: c.collab,
      statusSince: c.statusSince,
      supports: [...c.supports],
      note: '',
      custom: c.platform ? { 'fld-001': c.platform } : {},
      updatedAt: at,
    };
  });
}

const HISTORY_FIELDS = ['collab', 'grade', 'owner', 'date', 'supports'] as const;
type HistoryField = (typeof HISTORY_FIELDS)[number];

function previousValue(rng: Random, card: Card, field: HistoryField, names: readonly string[], today: string): string {
  if (field === 'collab') return rng.pick(COLLABS.filter((c) => c !== card.collab));
  if (field === 'grade') return rng.pick(['', ...GRADES].filter((g) => g !== card.grade));
  if (field === 'owner') return rng.pick(['', ...names].filter((n) => n !== card.owner));
  if (field === 'date') return card.date ? addDays(card.date, -rng.int(7, 30)) : addDays(today, rng.int(10, 60));
  return '';
}

/**
 * 카드마다 0~4건의 지난 변경(시드 기반, 결정적). 바뀐 뒤 값은 지금 카드 값이고 바꾼 사람은 가상 담당자다.
 * 협업 상태 변경은 상태 시작일에, 나머지는 오늘 전 1~60일 안에 둔다. 시각 순으로 hist-001 부터 번호를 붙인다.
 */
export function seedHistory(world: LaunchWorld, cards: readonly Card[]): HistoryEntry[] {
  const rng = createRandom(hashSeed(world.seed, 'lc-history'));
  const names = world.managers.map((m) => m.name);
  const drafts: Omit<HistoryEntry, 'id'>[] = [];
  for (const card of cards) {
    const n = rng.int(0, 4);
    for (const field of rng.shuffle(HISTORY_FIELDS).slice(0, n)) {
      const to = valueText(card, field);
      const from = previousValue(rng, card, field, names, world.today);
      if (from === to) continue;
      const day = field === 'collab' ? card.statusSince : addDays(world.today, -rng.int(1, 60));
      drafts.push({ cardId: card.id, cardTitle: card.title, at: clockOf(day), action: 'update', changes: [{ field, from, to }], by: rng.pick(names) });
    }
  }
  return drafts
    .sort((a, b) => a.at.localeCompare(b.at) || a.cardId.localeCompare(b.cardId))
    .map((d, i) => ({ id: `hist-${pad3(i + 1)}`, ...d }));
}

export function initialState(world: LaunchWorld): LcState {
  const cards = cardsFromWorld(world);
  const history = seedHistory(world, cards);
  const runs = seedRuns(world.scenario, clockOf(world.today));
  return {
    version: STATE_VERSION,
    seed: world.seed,
    scenario: world.scenario,
    today: world.today,
    clock: clockOf(world.today),
    cards,
    history,
    fields: DEFAULT_FIELDS.map((f) => ({ ...f, options: [...f.options] })),
    feed: world.feed.map(({ id, date, source, text }) => ({ id, date, source, text })),
    inbox: [],
    runs,
    seq: { card: cards.length, history: history.length, added: 0, run: runs.length, field: DEFAULT_FIELDS.length },
    managers: world.managers.map((m) => m.name),
    partners: world.partners.map((p) => ({ name: p.name, country: p.country })),
    actor: world.managers[0]?.name ?? '',
    firstLoadFailed: false,
  };
}

/** 툴바 "데이터 추가" 로 넣는 소식의 종류. 순서대로 돈다(추출 실패 사례 포함). */
export const EXTRA_KINDS = ['store', 'news', 'no-date', 'no-title'] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];
const EXTRA_SOURCE: Record<ExtraKind, FeedSource> = { store: 'store', news: 'news', 'no-date': 'news', 'no-title': 'meeting' };

/**
 * n 번째(1부터) 추가 소식. 소식 날짜는 오늘, 언급 일정은 오늘 + 10~50일. 기존 카드와 겹치지 않는 새 이름을 쓴다.
 * 상품 ID 는 pid-(9500 + n): 세계의 상품 ID(8040 미만)·피드 새 상품 ID(9000 대)와 겹치지 않는다.
 */
export function makeExtraFeedItem(world: LaunchWorld, n: number, today: string): FeedItem {
  const rng = createRandom(hashSeed(world.seed, `lc-extra-${n}`));
  const title = contentName(rng, new Set(world.contents.flatMap((c) => [c.title, ...c.aliases])));
  const partner = world.partners.length > 0 ? rng.pick(world.partners).name : studioName(rng, new Set());
  const date = addDays(today, rng.int(10, 50));
  const kind = EXTRA_KINDS[(n - 1) % EXTRA_KINDS.length];
  const text =
    kind === 'store'
      ? `[가상 스토어 목록] ${title} · ${partner} · 공개 예정 ${date} · 상품 ID pid-${9500 + n} · 링크 ${linkOf(title)}`
      : kind === 'news'
        ? `[가상 뉴스] ${partner}의 신규 콘텐츠 ${title}, ${date} 공개 예정`
        : kind === 'no-date'
          ? `[가상 뉴스] ${partner}의 신규 콘텐츠 ${title}, 공개 시점은 추후 안내`
          : `[가상 회의록] ${partner} 신규 협업 건 일정 논의, 세부 내용 미정`;
  return { id: `feed-add-${pad3(n)}`, date: today, source: EXTRA_SOURCE[kind], text };
}
