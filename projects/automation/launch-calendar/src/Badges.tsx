import { useI18n } from '@shared/i18n/I18nProvider';
import { GENRES, REGIONS } from '@synthetic/names';
import {
  AGE_RATINGS, COLLABS, GRADES, KINDS, SUPPORTS,
  type AgeRating, type Card, type CardPatch, type CardSource, type Collab, type Grade, type Kind, type Support,
} from '../domain';
import { dday, IMMINENT_DAYS, lateLevel } from '../rules';
import { BadgeMenu, type BadgeOption } from './BadgeMenu';
import { ddayText, useLabels, type Labels } from './labels';

/** 미판단 카드 표시. 'N' 은 화면용, 읽기 프로그램에는 글자로 알린다. */
export function NewBadge() {
  const { t } = useI18n();
  return (
    <span className="lc-n">
      <span aria-hidden="true">N</span>{' '}
      <span className="sr-only">{t('launchCalendar.newSr')}</span>
    </span>
  );
}

/** D-day 칩. 지난 카드·임박 카드는 모양을 바꾸지만 글자(D+n, D-n)가 늘 함께 있다. */
export function DdayChip({ card, today }: { card: Pick<Card, 'date'>; today: string }) {
  const d = dday(card, today);
  const late = lateLevel(card, today) > 0;
  const soon = !late && d !== null && d <= IMMINENT_DAYS;
  return <span className={`lc-dday${late ? ' is-late' : soon ? ' is-soon' : ''}`}>{ddayText(d)}</span>;
}

export function SourceBadge({ source }: { source: CardSource }) {
  const labels = useLabels();
  return <span className={`badge lc-source lc-source-${source}`}>{labels.source(source)}</span>;
}

/** 배지 메뉴로 고치는 필드. */
export const BADGE_FIELDS = ['kind', 'grade', 'ageRating', 'collab', 'supports'] as const;
export type BadgeField = (typeof BADGE_FIELDS)[number];
export const isBadgeField = (key: string): key is BadgeField => (BADGE_FIELDS as readonly string[]).includes(key);

/** 선택지 목록. 등급·이용 연령은 "없음"(빈 값)도 고를 수 있다. */
export function fieldOptions(labels: Labels, none: string) {
  const empty: BadgeOption = { value: '', label: none };
  return {
    kind: KINDS.map((v) => ({ value: v, label: labels.kind(v) })),
    grade: [...GRADES.map((v) => ({ value: v, label: labels.grade(v) })), empty],
    ageRating: [...AGE_RATINGS.map((v) => ({ value: v, label: labels.ageRating(v) })), empty],
    collab: COLLABS.map((v) => ({ value: v, label: labels.collab(v) })),
    supports: SUPPORTS.map((v) => ({ value: v, label: labels.support(v) })),
    country: REGIONS.map((v) => ({ value: v, label: labels.country(v) })),
    genre: GENRES.map((v) => ({ value: v, label: labels.genre(v) })),
  };
}

function badgePatch(field: BadgeField, next: string[]): CardPatch {
  if (field === 'supports') return { supports: next as Support[] };
  const v = next[0] ?? '';
  if (field === 'kind') return { kind: v as Kind };
  if (field === 'grade') return { grade: v as Grade | '' };
  if (field === 'ageRating') return { ageRating: v as AgeRating | '' };
  return { collab: v as Collab };
}

/**
 * 글자가 있는 배지. 누르면 배지 메뉴가 열리고 고른 값을 카드 패치로 알린다.
 * emptyText 를 주면 빈 값일 때 '-' 대신 그 글자를 보이고 접근 이름에도 쓴다(카드 패널에서 빈 지원 항목이 빈 등급의 '-' 와 나란히 보이지 않게).
 */
export function FieldBadge({ card, field, onPatch, emptyText }: { card: Card; field: BadgeField; onPatch: (card: Card, patch: CardPatch) => unknown; emptyText?: string }) {
  const { t } = useI18n();
  const labels = useLabels();
  const none = t('launchCalendar.none');
  const options = fieldOptions(labels, none)[field];
  let value: readonly string[];
  let text: string;
  let tone: string;
  if (field === 'supports') {
    value = card.supports;
    text = card.supports.length > 0 ? card.supports.map((s) => labels.support(s)).join(', ') : none;
    tone = card.supports.length > 0 ? 'some' : 'none';
  } else {
    value = [card[field]];
    text = labels.fieldValue(field, card[field]);
    tone = card[field] || 'none';
  }
  const multiple = field === 'supports';
  // 빈 값: 고른 것이 없음. 협업 상태의 '협업 안 함'(none)은 값이 있는 것이다.
  const empty = emptyText !== undefined && value.every((v) => v === '');
  return (
    <BadgeMenu
      field={labels.field(field, [])}
      title={card.title}
      display={empty ? emptyText : text}
      now={empty ? emptyText : undefined}
      className={`badge lc-${field}-${tone}`}
      options={options}
      value={value}
      multiple={multiple}
      onChange={(next) => void onPatch(card, badgePatch(field, next))}
    />
  );
}
