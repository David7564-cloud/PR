import { createRandom, hashSeed } from '@synthetic/prng';
import { contentName, studioName } from '@synthetic/names';
import type { ScenarioWorld } from '@synthetic/scenarios';
import { addDays, type Stage } from '@synthetic/world';
import { pad3, type Card, type FeedItem, type LcState } from './domain';

const DATE_IN_TEXT = /\d{4}-\d{2}-\d{2}/;

/**
 * 소식(이벤트)이 있는 콘텐츠 중 절반(시드 기반)을 보드에서 빼 둔다.
 * 빼 둔 콘텐츠의 소식은 수신함에서 "새 카드" 후보가, 나머지는 "중복" 후보가 된다.
 */
export function heldOutTitleIds(world: ScenarioWorld): Set<string> {
  const rng = createRandom(hashSeed(world.seed, 'lc-held-out'));
  const seen = new Set<string>();
  const held = new Set<string>();
  for (const e of world.events) {
    if (seen.has(e.titleId)) continue;
    seen.add(e.titleId);
    if (rng.chance(0.5)) held.add(e.titleId);
  }
  return held;
}

/**
 * 피드 = 세계의 이벤트 중 끝 날짜까지의 것.
 * 오류 시나리오: 순번 % 4 가 1 이면 날짜를 지우고, 2 이면 존재하지 않는 날짜로 바꾸고, 0 이면 같은 글의 중복 사본을 하나 더 넣는다.
 */
export function seedFeed(world: ScenarioWorld): FeedItem[] {
  const base: FeedItem[] = world.events
    .filter((e) => e.date <= world.endDate)
    .map((e) => ({ id: e.id, date: e.date, source: e.source, text: e.text }));
  if (world.scenario !== 'error') return base;
  const out: FeedItem[] = [];
  base.forEach((f, i) => {
    const kind = i % 4;
    if (kind === 1) out.push({ ...f, text: f.text.replace(DATE_IN_TEXT, '날짜 미정') });
    else if (kind === 2) out.push({ ...f, text: f.text.replace(DATE_IN_TEXT, (d) => `${d.slice(0, 4)}-13-01`) });
    else out.push(f);
    if (kind === 0) out.push({ ...f, id: `${f.id}-copy` });
  });
  return out;
}

/** 단계별 카드 날짜 범위(오늘 기준 일수, 임의값). 공개 전 단계는 미래, 공개 이후 단계는 과거. */
const STAGE_OFFSETS: Record<Stage, [number, number]> = {
  discovery: [45, 150],
  contract: [20, 75],
  preregister: [15, 45],
  launched: [-25, -1],
  live: [-180, -30],
  ended: [-400, -200],
};

/**
 * 첫 화면이 비어 보이지 않도록 카드 날짜를 합성 세계의 "오늘" 주변으로 다시 배치한다(시드 기반, 결정적).
 * 단계별 범위로 날짜를 정한 뒤, 섞은 순서의 앞 4장을 마감 임박(D-3·D-9·D-13)과 지연 1장(이번 달 안)으로 둔다.
 * 그래서 카드가 4장 이상이면 마감 임박 목록은 3장 이상, 오늘이 속한 달 캘린더에는 카드가 1장 이상 있다.
 * 피드 원문의 날짜는 바꾸지 않는다(수신함에서 "기존 카드 일정 갱신" 사례가 된다).
 */
export function spreadAroundToday(cards: readonly Card[], seed: number, today: string): Card[] {
  const rng = createRandom(hashSeed(seed, 'lc-dates'));
  const out = cards.map((c) => {
    const [min, max] = STAGE_OFFSETS[c.stage];
    return { ...c, date: addDays(today, rng.int(min, max)) };
  });
  const order = rng.shuffle(out.map((_, i) => i));
  const dayOfMonth = Number(today.slice(8));
  const focus: [Stage, number][] = [
    ['preregister', 3],
    ['contract', 9],
    ['preregister', 13],
    ['contract', -Math.min(4, dayOfMonth - 1)],
  ];
  focus.forEach(([stage, offset], k) => {
    const i = order[k];
    if (i !== undefined) out[i] = { ...out[i], stage, date: addDays(today, offset) };
  });
  return out;
}

export function initialState(world: ScenarioWorld, now: string): LcState {
  const held = heldOutTitleIds(world);
  const partnerById = new Map(world.partners.map((p) => [p.id, p]));
  const managerById = new Map(world.managers.map((m) => [m.id, m]));
  const seeded: Card[] = world.titles
    .filter((t) => !held.has(t.id))
    .map((t, i) => {
      const partner = partnerById.get(t.partnerId);
      const owner = partner ? (managerById.get(partner.managerId)?.name ?? '') : '';
      return {
        id: `card-${pad3(i + 1)}`,
        title: t.name,
        partner: partner?.name ?? '',
        contentType: t.genre,
        stage: t.stage,
        date: t.releaseDate,
        owner,
        note: '',
        source: 'seed',
        updatedAt: now,
      };
    });
  const cards = spreadAroundToday(seeded, world.seed, world.endDate);
  return {
    seed: world.seed,
    scenario: world.scenario,
    today: world.endDate,
    cards,
    history: [],
    feed: seedFeed(world),
    inbox: [],
    seq: { card: cards.length, history: 0, added: 0 },
    managers: world.managers.map((m) => m.name),
    partners: world.partners.map((p) => p.name),
    firstLoadFailed: false,
  };
}

/** 툴바 "데이터 추가"로 넣는 소식의 종류. 순서대로 돌아간다(실패 사례 포함). */
export const EXTRA_KINDS = ['complete', 'no-date', 'multiple-dates', 'no-title'] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];

/** n 번째(1부터) 추가 소식. 소식 날짜는 오늘, 언급 일정은 오늘 + 10~50일. */
export function makeExtraFeedItem(world: ScenarioWorld, n: number, today: string): FeedItem {
  const rng = createRandom(hashSeed(world.seed, `lc-extra-${n}`));
  const title = contentName(rng, new Set(world.titles.map((t) => t.name)));
  const partner = world.partners.length > 0 ? rng.pick(world.partners).name : studioName(rng, new Set());
  const date = addDays(today, 10 + rng.int(0, 40));
  const kind: ExtraKind = EXTRA_KINDS[(n - 1) % EXTRA_KINDS.length];
  const text =
    kind === 'complete'
      ? `[가상 뉴스] ${partner}의 신규 콘텐츠 ${title}, ${date} 공개 예정`
      : kind === 'no-date'
        ? `[가상 뉴스] ${partner}의 신규 콘텐츠 ${title}, 공개 시점은 추후 안내`
        : kind === 'multiple-dates'
          ? `[가상 회의록] ${title} 일정 재조정: ${date} 오픈 목표 (이전 안 ${addDays(date, -14)})`
          : `[가상 회의록] ${partner} 신규 협업 건 일정 논의, 세부 내용 미정`;
  return { id: `feed-${pad3(n)}`, date: today, source: kind === 'complete' || kind === 'no-date' ? 'news' : 'meeting', text };
}
