import type { RegistryEntry } from './aggregate';
import { CATEGORIES, FOCUS_AREAS, PROJECT_TYPES, type Category, type FocusArea, type ProjectType } from './constants';

/** type·focus: 'all'·미지정 = 전체. stack: ''·미지정 = 전체(정확히 같은 기술 이름만 고른다). */
export interface FilterState { category: Category | 'all'; query: string; type?: ProjectType | 'all'; stack?: string; focus?: FocusArea | 'all' }

export function matchesCategory(e: RegistryEntry, c: Category | 'all'): boolean {
  return c === 'all' || e.category === c || e.secondaryCategories.includes(c);
}

/** 검색 비교용 정규화: 한글 자모 분해(NFD) 입력도 NFC 데이터와 맞도록 NFC + 소문자. */
const norm = (s: string) => s.normalize('NFC').toLowerCase();

function haystack(e: RegistryEntry): string {
  return norm(
    [
      e.id,
      e.title.ko, e.title.en,
      e.summary.ko, e.summary.en,
      e.problem.ko, e.problem.en,
      e.solution.ko, e.solution.en,
      e.category,
      ...e.secondaryCategories,
      ...e.features.flatMap((x) => [x.label.ko, x.label.en]),
      ...e.stack,
    ].join(' '),
  );
}

export function filterEntries(entries: RegistryEntry[], f: FilterState): RegistryEntry[] {
  const q = norm(f.query.trim());
  return entries.filter(
    (e) =>
      matchesCategory(e, f.category) &&
      (!f.type || f.type === 'all' || e.type === f.type) &&
      (!f.focus || f.focus === 'all' || (e.focusAreas ?? []).includes(f.focus)) &&
      (!f.stack || e.stack.includes(f.stack)) &&
      (!q || haystack(e).includes(q)),
  );
}

export function categoriesIn(entries: RegistryEntry[]): Category[] {
  const used = new Set(entries.flatMap((e) => [e.category, ...e.secondaryCategories]));
  return CATEGORIES.filter((c) => used.has(c));
}

export function typesIn(entries: RegistryEntry[]): ProjectType[] {
  return PROJECT_TYPES.filter((t) => entries.some((e) => e.type === t));
}

export function stacksIn(entries: RegistryEntry[]): string[] {
  return [...new Set(entries.flatMap((e) => e.stack))].sort((a, b) => a.localeCompare(b));
}

export function focusAreasIn(entries: RegistryEntry[]): FocusArea[] {
  const used = new Set(entries.flatMap((e) => e.focusAreas ?? []));
  return FOCUS_AREAS.filter((a) => used.has(a));
}
