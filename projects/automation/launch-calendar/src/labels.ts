import { useI18n } from '@shared/i18n/I18nProvider';
import { GENRES, REGIONS } from '@synthetic/names';
import { AGE_RATINGS, CARD_SOURCES, COLLABS, GRADES, KINDS, SUPPORTS, type FieldDef } from '../domain';

/** D-day 글자: 오늘 D-day, 남으면 D-n, 지나면 D+n, 날짜 미정은 '-'. */
export function ddayText(d: number | null): string {
  if (d === null) return '-';
  if (d === 0) return 'D-day';
  return d > 0 ? `D-${d}` : `D+${-d}`;
}

/** ISO 시각을 'YYYY-MM-DD HH:mm'(UTC)으로. */
export function timeText(iso: string): string {
  return iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso;
}

const GROUPS = {
  kinds: KINDS,
  collabs: COLLABS,
  sources: CARD_SOURCES,
  supports: SUPPORTS,
  grades: GRADES,
  ageRatings: AGE_RATINGS,
  contentTypes: GENRES,
  countries: REGIONS,
} as const;
type Group = keyof typeof GROUPS;
/** 필드 → 값 이름표 묶음. */
const FIELD_GROUP: Record<string, Group> = {
  kind: 'kinds', collab: 'collabs', source: 'sources', supports: 'supports', grade: 'grades', ageRating: 'ageRatings', genre: 'contentTypes', country: 'countries',
};

/** 코드 값의 화면 이름. 사전에 없는 값은 그대로, 빈 값은 '-'. */
export function useLabels() {
  const { t } = useI18n();
  const none = t('launchCalendar.none');
  const of = (group: Group, v: string): string => {
    if (!v) return none;
    return (GROUPS[group] as readonly string[]).includes(v) ? t(`launchCalendar.${group}.${v}`) : v;
  };
  /**
   * 열·필드 이름. 사용자 정의는 필드 이름.
   * 목록에 없는 사용자 정의 키(지운 필드: 이력의 변경은 필드 키만 남긴다)는 '삭제된 필드'.
   */
  const field = (key: string, fields: readonly FieldDef[]): string =>
    key.startsWith('custom:')
      ? (fields.find((f) => `custom:${f.id}` === key)?.name ?? t('launchCalendar.deletedField'))
      : t(`launchCalendar.fields.${key}`);
  /** 이력·CSV 의 글자 값(valueText 결과)을 화면 이름으로. */
  const fieldValue = (key: string, raw: string): string => {
    if (!raw) return none;
    const group = FIELD_GROUP[key];
    if (!group) return raw;
    if (key === 'supports') return raw.split(', ').map((s) => of('supports', s)).join(', ');
    return of(group, raw);
  };
  return {
    kind: (v: string) => of('kinds', v),
    collab: (v: string) => of('collabs', v),
    source: (v: string) => of('sources', v),
    support: (v: string) => of('supports', v),
    grade: (v: string) => of('grades', v),
    ageRating: (v: string) => of('ageRatings', v),
    genre: (v: string) => of('contentTypes', v),
    country: (v: string) => of('countries', v),
    field,
    fieldValue,
  };
}
export type Labels = ReturnType<typeof useLabels>;
