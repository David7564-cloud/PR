import type { DatePreset, DateRangeValue } from '@shared/components/DateRange';
import type { MultiOption } from '@shared/components/MultiSelect';
import type { CsvColumn } from '@shared/demo-kit/csv';
import { addDays } from '@synthetic/world';
import { byDateThenId, normalizeTitle, valueText, type Card, type FieldDef } from '../domain';
import { dday, GRADE_ORDER } from '../rules';
import { ddayText, type Labels } from './labels';

/** 리스트의 기본 열(처음 순서). 사용자 정의 필드 열의 키는 `custom:<필드 id>`. */
export const CORE_COLUMNS = [
  'title', 'kind', 'productId', 'link', 'partner', 'country', 'owner', 'genre', 'grade', 'ageRating', 'date', 'dday', 'earlyDate', 'source', 'collab', 'supports', 'note',
] as const;
export type CoreColumn = (typeof CORE_COLUMNS)[number];
/** 처음 보이는 기본 열. 사용자 정의 필드 열은 처음부터 보인다. */
export const DEFAULT_VISIBLE: readonly string[] = ['title', 'partner', 'owner', 'grade', 'date', 'dday', 'collab', 'supports', 'source'];
/** 열 폭(px): 하한·상한·키보드 한 번 이동 폭·기본 폭·제목 열 폭·열마다 다른 기본 폭(모두 이 데모에서 정한 값). */
export const MIN_WIDTH = 60;
export const MAX_WIDTH = 480;
export const WIDTH_STEP = 20;
export const DEFAULT_WIDTH = 140;
export const TITLE_WIDTH = 220;
/** 기본 폭과 다른 열. 담당·파트너는 가상 이름 끝 글자(A~D 등)까지 보이게 넓히고, 짧은 값(등급·D-day)은 줄인다. */
export const COLUMN_WIDTHS: Readonly<Record<string, number>> = { title: TITLE_WIDTH, partner: 170, owner: 170, grade: 100, dday: 100 };
/** 값 체크 필터에서 "빈 값" 을 뜻하는 토큰. */
export const EMPTY = '__empty';
/** 값 체크 필터를 여는 기본 열. 사용자 정의 필드는 선택형만 연다. */
export const FILTERABLE_CORE: readonly string[] = ['kind', 'partner', 'country', 'owner', 'genre', 'grade', 'ageRating', 'source', 'collab', 'supports'];

export interface ColumnPref { key: string; visible: boolean; width: number }
export type SortDir = 'asc' | 'desc';
export interface SortState { key: string; dir: SortDir }
export interface ListFilters { search: string; period: DateRangeValue | null; values: Record<string, string[]> }
export const NO_FILTERS: ListFilters = { search: '', period: null, values: {} };

const customKey = (f: FieldDef): string => `custom:${f.id}`;
const widthOf = (key: string): number => COLUMN_WIDTHS[key] ?? DEFAULT_WIDTH;
const clampWidth = (w: number): number => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(w)));
const defaultPref = (key: string): ColumnPref => ({ key, visible: key.startsWith('custom:') || DEFAULT_VISIBLE.includes(key), width: widthOf(key) });

/** 쓸 수 있는 열. 숨긴 사용자 정의 필드는 뺀다. */
export function columnKeys(fields: readonly FieldDef[]): string[] {
  return [...CORE_COLUMNS, ...fields.filter((f) => !f.hidden).map(customKey)];
}

export function defaultColumns(fields: readonly FieldDef[]): ColumnPref[] {
  return columnKeys(fields).map(defaultPref);
}

/** 저장된 열 설정을 지금 필드에 맞춘다: 모르는 열·중복은 빼고, 빠진 열은 기본값으로 맨 뒤에 붙인다. 제목 열은 늘 보인다. */
export function sanitizeColumns(raw: unknown, fields: readonly FieldDef[]): ColumnPref[] {
  const keys = columnKeys(fields);
  const out: ColumnPref[] = [];
  if (Array.isArray(raw)) {
    for (const x of raw) {
      if (typeof x !== 'object' || x === null) continue;
      const { key, visible, width } = x as Record<string, unknown>;
      if (typeof key !== 'string' || !keys.includes(key) || out.some((c) => c.key === key)) continue;
      out.push({
        key,
        visible: key === 'title' || visible === true,
        width: typeof width === 'number' && Number.isFinite(width) ? clampWidth(width) : widthOf(key),
      });
    }
  }
  for (const key of keys) if (!out.some((c) => c.key === key)) out.push(defaultPref(key));
  return out;
}

export function moveColumn(cols: readonly ColumnPref[], key: string, delta: -1 | 1): ColumnPref[] {
  const i = cols.findIndex((c) => c.key === key);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= cols.length) return cols as ColumnPref[];
  const next = [...cols];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** 제목 열은 끌 수 없다. */
export function toggleColumn(cols: readonly ColumnPref[], key: string): ColumnPref[] {
  return cols.map((c) => (c.key === key && key !== 'title' ? { ...c, visible: !c.visible } : c));
}

export function resizeColumn(cols: readonly ColumnPref[], key: string, width: number): ColumnPref[] {
  return cols.map((c) => (c.key === key ? { ...c, width: clampWidth(width) } : c));
}

/** 칸의 원래 글자 값(정렬·검색·CSV 빈칸 판단). D-day 는 일수 글자, 날짜 미정은 빈 값. */
export function cellText(card: Card, key: string, today: string): string {
  if (key === 'dday') {
    const d = dday(card, today);
    return d === null ? '' : String(d);
  }
  return valueText(card, key);
}

/** 화면·CSV 에 보이는 글자. 빈 값은 '-'. */
export function displayText(card: Card, key: string, today: string, labels: Labels): string {
  if (key === 'dday') return ddayText(dday(card, today));
  return labels.fieldValue(key, cellText(card, key, today));
}

function sortKeyOf(card: Card, key: string, today: string, fields: readonly FieldDef[]): string | number | null {
  if (key === 'dday') return dday(card, today);
  if (key === 'grade') return card.grade ? GRADE_ORDER[card.grade] : null;
  const text = cellText(card, key, today);
  if (text === '') return null;
  const f = fields.find((x) => customKey(x) === key);
  return f?.type === 'number' ? Number(text) : text.toLowerCase();
}

/** 정렬. 빈 값은 방향과 상관없이 맨 뒤, 같으면 날짜·id 순. 정렬이 없으면 날짜 순. */
export function sortCards(cards: readonly Card[], sort: SortState | null, today: string, fields: readonly FieldDef[]): Card[] {
  if (!sort) return [...cards].sort(byDateThenId);
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...cards].sort((a, b) => {
    const x = sortKeyOf(a, sort.key, today, fields);
    const y = sortKeyOf(b, sort.key, today, fields);
    if (x === null || y === null) return x === y ? byDateThenId(a, b) : x === null ? 1 : -1;
    const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return cmp !== 0 ? sign * Math.sign(cmp) : byDateThenId(a, b);
  });
}

/** 값 체크 필터가 보는 값. 지원 항목은 여러 개, 빈 값은 EMPTY. */
export function tokensOf(card: Card, key: string): string[] {
  if (key === 'supports') return card.supports.length > 0 ? [...card.supports] : [EMPTY];
  const v = valueText(card, key);
  return [v === '' ? EMPTY : v];
}

export function isFilterable(key: string, fields: readonly FieldDef[]): boolean {
  if (FILTERABLE_CORE.includes(key)) return true;
  return fields.find((f) => customKey(f) === key)?.type === 'select';
}

/** 열의 값 목록(지금 카드에 있는 값만). 이름표 순, 빈 값은 맨 뒤. */
export function valueOptions(cards: readonly Card[], key: string, labels: Labels, emptyLabel: string): MultiOption[] {
  const seen = new Set<string>();
  for (const c of cards) for (const t of tokensOf(c, key)) seen.add(t);
  const opts = [...seen]
    .filter((t) => t !== EMPTY)
    .map((t) => ({ value: t, label: key === 'supports' ? labels.support(t) : labels.fieldValue(key, t) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return seen.has(EMPTY) ? [...opts, { value: EMPTY, label: emptyLabel }] : opts;
}

/** 통합 검색(제목·별칭·파트너·상품 ID·담당·메모), 기간(날짜 미정 제외), 열별 값 체크. */
export function matchesFilters(card: Card, f: ListFilters): boolean {
  const q = normalizeTitle(f.search);
  if (q) {
    const hay = [card.title, ...card.aliases, card.partner, card.productId, card.owner, card.note].map(normalizeTitle);
    if (!hay.some((h) => h.includes(q))) return false;
  }
  if (f.period && (!card.date || card.date < f.period.from || card.date > f.period.to)) return false;
  for (const [key, list] of Object.entries(f.values)) {
    if (list.length > 0 && !tokensOf(card, key).some((t) => list.includes(t))) return false;
  }
  return true;
}

/**
 * 값 필터를 지금 필드에 맞춘다: 없어졌거나 숨겼거나 선택형이 아닌 사용자 정의 필드의 값 필터는 빼고,
 * 선택형은 지금 선택지와 빈 값 토큰만 남긴다(남은 값이 없으면 그 열 필터를 뺀다). 기본 열 필터·검색·기간은 그대로.
 */
export function sanitizeFilters(filters: ListFilters, fields: readonly FieldDef[]): ListFilters {
  const values: Record<string, string[]> = {};
  for (const [key, list] of Object.entries(filters.values)) {
    if (!key.startsWith('custom:')) {
      values[key] = list;
      continue;
    }
    const f = fields.find((x) => customKey(x) === key);
    if (!f || f.hidden || f.type !== 'select') continue;
    const kept = list.filter((v) => v === EMPTY || f.options.includes(v));
    if (kept.length > 0) values[key] = kept;
  }
  return { ...filters, values };
}

/** 적용 중인 조건 수(검색·기간·값 필터 열). */
export function activeFilterCount(f: ListFilters): number {
  return (f.search.trim() ? 1 : 0) + (f.period ? 1 : 0) + Object.values(f.values).filter((v) => v.length > 0).length;
}

export const PERIOD_KEYS = ['past30', 'next30', 'next90', 'thisYear', 'nextYear'] as const;
export type PeriodKey = (typeof PERIOD_KEYS)[number];

export function periodRange(key: PeriodKey, today: string): DateRangeValue {
  const y = Number(today.slice(0, 4));
  if (key === 'past30') return { from: addDays(today, -30), to: today };
  if (key === 'next30') return { from: today, to: addDays(today, 30) };
  if (key === 'next90') return { from: today, to: addDays(today, 90) };
  if (key === 'thisYear') return { from: `${y}-01-01`, to: `${y}-12-31` };
  return { from: `${y + 1}-01-01`, to: `${y + 1}-12-31` };
}

export function periodPresets(today: string, label: (key: PeriodKey) => string): DatePreset[] {
  return PERIOD_KEYS.map((key) => ({ key, label: label(key), range: periodRange(key, today) }));
}

/** 기간 선택의 최소·최대: 작년 1월 1일 ~ 내년 12월 31일. */
export function periodBounds(today: string): { min: string; max: string } {
  const y = Number(today.slice(0, 4));
  return { min: `${y - 1}-01-01`, max: `${y + 1}-12-31` };
}

/** CSV 열: 머리글은 열 이름, 값은 화면 글자(빈 값은 빈 칸). 수식 주입은 toCsv 의 csvCell 이 막는다. */
export function csvColumns(keys: readonly string[], fields: readonly FieldDef[], today: string, labels: Labels): CsvColumn<Card>[] {
  return keys.map((key) => ({
    header: labels.field(key, fields),
    value: (c: Card) => (cellText(c, key, today) === '' ? '' : displayText(c, key, today, labels)),
  }));
}
