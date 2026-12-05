import { useI18n } from '@shared/i18n/I18nProvider';

const KNOWN_CODES = ['SIMULATED_TIMEOUT', 'SIMULATED_FAILURE', 'SIMULATED_TOOL_ERROR', 'VALIDATION', 'NOT_FOUND', 'INVALID_STATE'] as const;

/** 오류 코드(errorCode(e))를 화면 문구로 바꾼다. 핸들러 메시지는 보이지 않고, 모르는 코드는 일반 문구. */
export function useReason(): (code: string | undefined) => string {
  const { t } = useI18n();
  return (code) =>
    code && (KNOWN_CODES as readonly string[]).includes(code) ? t(`agentOffice.errorCodes.${code}`) : t('agentOffice.errorCodes.other');
}
