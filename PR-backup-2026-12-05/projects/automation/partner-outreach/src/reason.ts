import { useI18n } from '@shared/i18n/I18nProvider';

/**
 * 핸들러·라우터가 돌려주는 오류 코드. 하나씩 `partnerOutreach.errorCodes.*`(사유)와 `partnerOutreach.nextStep.*`(다음 할 일)
 * 문구가 있다(i18n-keys 테스트가 소스에서 코드를 읽어 이 목록과 대조한다).
 */
export const KNOWN_ERROR_CODES = [
  'SIMULATED_TIMEOUT', 'VALIDATION', 'NOT_FOUND', 'INVALID_STATE', 'NO_CONTACT', 'INVALID_OUTPUT', 'DRAFT_EDITED', 'DRAFT_STALE',
] as const;

const known = (code: string | undefined): code is string => Boolean(code) && (KNOWN_ERROR_CODES as readonly string[]).includes(code as string);

/** 오류 코드를 화면 문구로 바꾼다. 핸들러 메시지는 보이지 않고, 모르는 코드는 일반 문구. */
export function useReason(): (code: string | undefined) => string {
  const { t } = useI18n();
  return (code) => (known(code) ? t(`partnerOutreach.errorCodes.${code}`) : t('partnerOutreach.errorCodes.other'));
}

/** 오류 코드 → 사유와 다음 할 일(예: 연락처 없음 → "연락처를 먼저 저장하세요"). "다시 시도" 만 권하지 않게 코드마다 다르다. */
export function useFailure(): (code: string | undefined) => { reason: string; next: string } {
  const { t } = useI18n();
  return (code) =>
    known(code)
      ? { reason: t(`partnerOutreach.errorCodes.${code}`), next: t(`partnerOutreach.nextStep.${code}`) }
      : { reason: t('partnerOutreach.errorCodes.other'), next: t('partnerOutreach.nextStep.other') };
}
