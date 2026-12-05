import { useI18n } from '@shared/i18n/I18nProvider';
import { GENRES } from '@synthetic/names';
import { STAGES } from '@synthetic/world';
import type { CardField } from '../domain';

const KNOWN_TYPES: readonly string[] = GENRES;
const KNOWN_STAGES: readonly string[] = STAGES;

/** 카드 값의 화면 표시. 사전에 없는 콘텐츠 유형·단계는 원래 값을 그대로 보인다. */
export function useLabels() {
  const { t } = useI18n();
  const contentType = (v: string): string => (KNOWN_TYPES.includes(v) ? t(`launchCalendar.contentTypes.${v}`) : v);
  const stage = (v: string): string => (KNOWN_STAGES.includes(v) ? t(`launchCalendar.stages.${v}`) : v);
  /** 이력의 변경 값 표시. 빈 값은 —. */
  const fieldValue = (field: CardField, v: string): string => {
    if (!v) return '—';
    if (field === 'stage') return stage(v);
    if (field === 'contentType') return contentType(v);
    return v;
  };
  return { contentType, stage, fieldValue };
}
