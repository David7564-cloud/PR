import { blankCard, LIMITS, MAX_ALIASES, nameKey, type Card, type FeedSource, type Kind, type MatchBy, type MatchHint } from './domain';

/** 자동수집 소식에서 뽑아 사람이 확인한 값. */
export interface Candidate {
  /** null = 소식 문장에 종류가 없음. 이름·별칭 일치에서 종류를 거르지 않고, 새 카드는 신규 출시로 만든다. */
  kind: Kind | null;
  title: string;
  partner: string;
  date: string;
  productId: string;
  link: string;
  source: FeedSource;
  /** 소식 날짜. 메모의 출처 표시에 쓴다. */
  feedDate: string;
}

/** 병합이 채울 수 있는 빈칸. 협업 상태·담당·등급 같은 판단 값은 넣지 않는다. */
export const FILLABLE = ['partner', 'date', 'productId', 'link'] as const;
export type Fillable = (typeof FILLABLE)[number];

const hint = (card: Card, by: MatchBy): MatchHint => ({ cardId: card.id, title: card.title, by });

/**
 * 기존 카드 찾기: 링크 → 상품 ID → 제목 → 별칭(이름은 nameKey: 전각·기호·대소문자·공백 무시). 같은 기준에 여러 장이면 id 가 작은 카드.
 * 링크·상품 ID 는 카드마다 고유한 키라 종류와 상관없이 전체 카드에서 찾는다.
 * 이름·별칭 단계만 후보에 종류가 있으면 같은 종류(신규 출시/업데이트) 카드를 본다. 종류가 비어 있으면(null) 모든 카드를 본다.
 */
export function findMatch(c: Candidate, cards: readonly Card[]): MatchHint | null {
  const sorted = [...cards].sort((a, b) => a.id.localeCompare(b.id));
  if (c.link) {
    const m = sorted.find((x) => x.link === c.link);
    if (m) return hint(m, 'link');
  }
  if (c.productId) {
    const m = sorted.find((x) => x.productId === c.productId);
    if (m) return hint(m, 'product-id');
  }
  const name = nameKey(c.title);
  if (name) {
    const sameKind = sorted.filter((x) => !c.kind || x.kind === c.kind);
    const m = sameKind.find((x) => nameKey(x.title) === name) ?? sameKind.find((x) => x.aliases.some((a) => nameKey(a) === name));
    if (m) return hint(m, 'name');
  }
  return null;
}

/** 메모에 남기는 출처 표시: [원천 소식날짜]. */
export const sourceTag = (c: Pick<Candidate, 'source' | 'feedDate'>): string => `[${c.source} ${c.feedDate}]`;

/** 카드마다 달라야 하는 키. 다른 카드가 이미 쓰는 값은 병합으로 채우지 않는다. */
export const UNIQUE_KEYS = ['productId', 'link'] as const;
export type UniqueKey = (typeof UNIQUE_KEYS)[number];

/** others 의 카드가 이미 쓰는 상품 ID·링크(UNIQUE_KEYS 순서). 빈 값은 보지 않는다. */
export function takenKeys(keys: Pick<Card, UniqueKey>, others: readonly Pick<Card, UniqueKey>[]): UniqueKey[] {
  return UNIQUE_KEYS.filter((f) => keys[f] !== '' && others.some((x) => x[f] === keys[f]));
}

/**
 * 빈칸만 채운 새 카드와 채운 필드. 비어 있지 않은 값은 덮지 않는다.
 * cards 는 전체 카드 목록(합칠 카드 자신은 id 로 뺀다). 다른 카드가 쓰는 상품 ID·링크는 채우지 않는다.
 * 카드의 선공개 시작일보다 이른 공개 예정일도 채우지 않는다(filled 에도 없다). 선공개 시작일은 병합이 채우는 칸이 아니다.
 * 이름이 다르고 다른 카드의 제목과도 겹치지 않으면 별칭에 더하고(상한 안에서), 메모 끝에 출처 표시를 한 번만 붙인다(길이 상한 안에서).
 */
export function mergeCandidate(card: Card, c: Candidate, cards: readonly Card[]): { card: Card; filled: Fillable[] } {
  const others = cards.filter((x) => x.id !== card.id);
  const next: Card = { ...card, aliases: [...card.aliases] };
  const filled: Fillable[] = [];
  for (const f of FILLABLE) {
    // 공개 예정일은 선공개 시작일보다 이를 수 없다(checkDateOrder 와 같은 규칙). 어긋나면 채우지 않는다.
    if (f === 'date' && next.earlyDate && c.date && c.date < next.earlyDate) continue;
    if (!next[f] && c[f] && !((UNIQUE_KEYS as readonly string[]).includes(f) && others.some((x) => x[f] === c[f]))) {
      next[f] = c[f];
      filled.push(f);
    }
  }
  const name = nameKey(c.title);
  const known =
    nameKey(next.title) === name || next.aliases.some((a) => nameKey(a) === name) || others.some((x) => nameKey(x.title) === name);
  if (name && !known && next.aliases.length < MAX_ALIASES && c.title.trim().length <= LIMITS.alias) next.aliases.push(c.title.trim());
  const tag = sourceTag(c);
  if (!next.note.includes(tag)) {
    const note = next.note ? `${next.note} ${tag}` : tag;
    if (note.length <= LIMITS.note) next.note = note;
  }
  return { card: next, filled };
}

/** 일치하는 카드가 없을 때 만드는 새 카드: 자동수집 구간의 미판단 카드. 종류를 모르면 신규 출시. */
export function cardFromCandidate(c: Candidate, id: string, today: string, at: string, country: string): Card {
  return {
    ...blankCard(id, today, at),
    kind: c.kind ?? 'release',
    title: c.title.trim(),
    partner: c.partner,
    country,
    productId: c.productId,
    link: c.link,
    date: c.date,
    source: c.source,
    collab: 'undecided',
    note: sourceTag(c),
  };
}
