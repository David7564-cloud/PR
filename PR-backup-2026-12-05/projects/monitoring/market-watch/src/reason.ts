import { useI18n } from '@shared/i18n/I18nProvider';

/**
 * 핸들러·작업·이력·라우터가 돌려주는 오류 코드. 하나씩 `marketWatch.errorCodes.*` 문구가 있다
 * (i18n-keys 테스트가 소스에서 코드를 읽어 이 목록과 대조한다).
 */
export const KNOWN_ERROR_CODES = [
  'SOURCE_TIMEOUT', 'SOURCE_UNAVAILABLE', 'NOT_COLLECTED', 'MISSED_RUN', 'SIMULATED_TIMEOUT', 'VALIDATION', 'NOT_FOUND', 'LIMIT', 'NO_CANDIDATE',
  'INVALID_STATE',
] as const;

/** 오류 코드를 화면 문구로 바꾼다. 핸들러 메시지는 보이지 않고, 모르는 코드는 일반 문구. */
export function useReason(): (code: string | undefined) => string {
  const { t } = useI18n();
  return (code) =>
    code && (KNOWN_ERROR_CODES as readonly string[]).includes(code) ? t(`marketWatch.errorCodes.${code}`) : t('marketWatch.errorCodes.other');
}
