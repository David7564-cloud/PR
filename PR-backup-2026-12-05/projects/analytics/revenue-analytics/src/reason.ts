import { useI18n } from '@shared/i18n/I18nProvider';

/** 핸들러·라우터가 돌려주는 오류 코드. 하나씩 `revenueAnalytics.errorCodes.*` 문구가 있다(i18n-keys 테스트). */
export const KNOWN_ERROR_CODES = ['SIMULATED_TIMEOUT', 'SIMULATED_FAILURE', 'VALIDATION', 'NOT_FOUND', 'INVALID_STATE'] as const;

/** Mock API 오류 코드 → 화면 문구. 핸들러 메시지는 보이지 않고, 모르는 코드는 일반 문구. */
export function useReason(): (code: string | undefined) => string {
  const { t } = useI18n();
  return (code) =>
    code && (KNOWN_ERROR_CODES as readonly string[]).includes(code)
      ? t(`revenueAnalytics.errorCodes.${code}`)
      : t('revenueAnalytics.errorCodes.other');
}
