import { useI18n } from '@shared/i18n/I18nProvider';

const KNOWN_CODES = ['SIMULATED_TIMEOUT', 'SIMULATED_FAILURE', 'VALIDATION', 'NOT_FOUND', 'INVALID_STATE', 'INVALID_OUTPUT', 'LIMIT'] as const;

/** 오류 코드(errorCode(e))를 화면 문구로 바꾼다. 핸들러 메시지는 보이지 않고, 모르는 코드는 일반 문구. */
export function useReason(): (code: string | undefined) => string {
  const { t } = useI18n();
  return (code) =>
    code && (KNOWN_CODES as readonly string[]).includes(code) ? t(`launchCalendar.errorCodes.${code}`) : t('launchCalendar.errorCodes.other');
}
