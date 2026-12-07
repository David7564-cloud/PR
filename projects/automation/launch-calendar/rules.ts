import { daysBetween } from '@synthetic/world';
import { byDateThenId, type Card, type Grade } from './domain';

/** 카드 패널 구간: 큐레이션·자동수집·협업 안 함. 저장하지 않고 협업 상태와 출처에서 계산한다. */
export const SEGMENTS = ['curated', 'auto', 'skip'] as const;
export type Segment = (typeof SEGMENTS)[number];
/** 구간 안의 접는 묶음(표시 순서). */
export const GROUPS = ['upcoming', 'undated', 'needs-early', 'pending-entry'] as const;
export type Group = (typeof GROUPS)[number];
/** 할 일 레인 7개(표시 순서). */
export const LANES = ['support-needed', 'overdue', 'imminent', 'undecided', 'pending-entry', 'stale', 'undated'] as const;
export type Lane = (typeof LANES)[number];
/** 사이드바 필터 칩. */
export const CHIPS = ['all', 'undecided', 'imminent', 'overdue', 'undated', 'active'] as const;
export type Chip = (typeof CHIPS)[number];

/** 임박 = 오늘부터 이 일수 안, 정체 = 미판단·검토 상태가 이 일수를 넘게 그대로, 지난 정도 단계 경계(모두 이 데모에서 정한 값). */
export const IMMINENT_DAYS = 7;
export const STALE_DAYS = 14;
export const LATE_STEPS = [7, 30] as const;
/** 등급 정렬 순서. 등급 없음은 맨 뒤. */
export const GRADE_ORDER: Record<Grade | '', number> = { s: 0, a: 1, b: 2, c: 3, d: 4, '': 5 };

type CardLike = Pick<Card, 'collab' | 'source' | 'date' | 'earlyDate' | 'supports' | 'productId' | 'statusSince'>;

export function segmentOf(card: Pick<Card, 'collab' | 'source'>): Segment {
  if (card.collab === 'none') return 'skip';
  if (card.collab === 'active' || card.collab === 'done' || card.source === 'manual') return 'curated';
  return 'auto';
}

/** 선공개 시작일이 있는데 지원 항목에 선공개가 없다. */
export function needsEarly(card: Pick<Card, 'earlyDate' | 'supports'>): boolean {
  return card.earlyDate !== '' && !card.supports.includes('early-access');
}

/** 묶음 배정: 날짜 미정 → 선공개 지원 요청 필요 → 등록 대기(상품 ID 없음) → 공개 예정(지난 카드 포함). */
export function groupOf(card: Pick<Card, 'date' | 'earlyDate' | 'supports' | 'productId'>): Group {
  if (!card.date) return 'undated';
  if (needsEarly(card)) return 'needs-early';
  if (!card.productId) return 'pending-entry';
  return 'upcoming';
}

/** 오늘에서 공개 예정일까지 일수. 지났으면 음수, 날짜 미정은 null. */
export function dday(card: Pick<Card, 'date'>, today: string): number | null {
  return card.date ? daysBetween(today, card.date) : null;
}

/** 지난 정도 단계: 0 안 지남, 1 은 1~7일, 2 는 8~30일, 3 은 30일 넘음. */
export function lateLevel(card: Pick<Card, 'date'>, today: string): 0 | 1 | 2 | 3 {
  const d = dday(card, today);
  if (d === null || d >= 0) return 0;
  const late = -d;
  if (late <= LATE_STEPS[0]) return 1;
  if (late <= LATE_STEPS[1]) return 2;
  return 3;
}

/** 완료·협업 안 함은 할 일에서 뺀다. */
export const isOpen = (card: Pick<Card, 'collab'>): boolean => card.collab !== 'done' && card.collab !== 'none';

export function lanesOf(card: CardLike, today: string): Lane[] {
  const out: Lane[] = [];
  const open = isOpen(card);
  const d = dday(card, today);
  if (open && needsEarly(card)) out.push('support-needed');
  if (open && d !== null && d < 0) out.push('overdue');
  if (open && d !== null && d >= 0 && d <= IMMINENT_DAYS) out.push('imminent');
  if (card.collab === 'undecided') out.push('undecided');
  if (open && !card.productId) out.push('pending-entry');
  if ((card.collab === 'undecided' || card.collab === 'review') && daysBetween(card.statusSince, today) > STALE_DAYS) out.push('stale');
  if (open && !card.date) out.push('undated');
  return out;
}

export function todoLanes(cards: readonly Card[], today: string): Record<Lane, Card[]> {
  const out = Object.fromEntries(LANES.map((l) => [l, [] as Card[]])) as Record<Lane, Card[]>;
  for (const c of [...cards].sort(byDateThenId)) for (const lane of lanesOf(c, today)) out[lane].push(c);
  return out;
}

export interface OwnerLaneRow { owner: string; counts: Record<Lane, number>; total: number }

/** 할 일이 하나라도 있는 카드의 담당자별 레인 건수. total 은 할 일이 있는 카드 수. 담당 없음('')은 맨 뒤. */
export function ownerLaneCounts(cards: readonly Card[], today: string): OwnerLaneRow[] {
  const rows = new Map<string, OwnerLaneRow>();
  for (const c of cards) {
    const lanes = lanesOf(c, today);
    if (lanes.length === 0) continue;
    let row = rows.get(c.owner);
    if (!row) {
      row = { owner: c.owner, counts: Object.fromEntries(LANES.map((l) => [l, 0])) as Record<Lane, number>, total: 0 };
      rows.set(c.owner, row);
    }
    row.total += 1;
    for (const lane of lanes) row.counts[lane] += 1;
  }
  return [...rows.values()].sort((a, b) => (a.owner === '' ? 1 : b.owner === '' ? -1 : a.owner.localeCompare(b.owner)));
}

export interface PanelSection { segment: Segment; total: number; groups: { group: Group; cards: Card[] }[] }

/** 구간 3 × 묶음 4. 빈 구간·묶음도 남긴다. 묶음 안은 날짜 순. */
export function panelSections(cards: readonly Card[]): PanelSection[] {
  const sorted = [...cards].sort(byDateThenId);
  return SEGMENTS.map((segment) => {
    const inSeg = sorted.filter((c) => segmentOf(c) === segment);
    return { segment, total: inSeg.length, groups: GROUPS.map((group) => ({ group, cards: inSeg.filter((c) => groupOf(c) === group) })) };
  });
}

/** 임박·지남·날짜 미정 칩은 같은 이름의 할 일 레인과 같은 기준(열린 카드만, 완료·협업 안 함 제외)으로 센다. */
export function chipMatches(chip: Chip, card: CardLike, today: string): boolean {
  if (chip === 'all') return true;
  if (chip === 'undecided') return card.collab === 'undecided';
  if (chip === 'active') return card.collab === 'active';
  return lanesOf(card, today).includes(chip);
}

export function chipCounts(cards: readonly Card[], today: string): Record<Chip, number> {
  const out = Object.fromEntries(CHIPS.map((c) => [c, 0])) as Record<Chip, number>;
  for (const card of cards) for (const chip of CHIPS) if (chipMatches(chip, card, today)) out[chip] += 1;
  return out;
}

export function byGradeThenTitle(a: Card, b: Card): number {
  return GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade] || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
}

/** 그 달의 날짜별 카드. 날짜 칸 안은 등급 순. */
export function cardsByDay(cards: readonly Card[], ym: string): Map<string, Card[]> {
  const out = new Map<string, Card[]>();
  for (const c of cards) {
    if (!c.date.startsWith(`${ym}-`)) continue;
    out.set(c.date, [...(out.get(c.date) ?? []), c]);
  }
  for (const [k, list] of out) out.set(k, list.sort(byGradeThenTitle));
  return new Map([...out.entries()].sort(([a], [b]) => a.localeCompare(b)));
}
