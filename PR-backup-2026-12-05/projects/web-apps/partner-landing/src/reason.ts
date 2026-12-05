import { useI18n } from '@shared/i18n/I18nProvider';

/**
 * 핸들러·라우터가 돌려주는 오류 코드. 하나씩 `partnerLanding.errorCodes.*`(사유)와 `partnerLanding.nextStep.*`(다음 할 일)
 * 문구가 있다(i18n-keys 테스트가 소스에서 코드를 읽어 이 목록과 대조한다).
 */
export const KNOWN_ERROR_CODES = ['SIMULATED_TIMEOUT', 'SIMULATED_FAILURE', 'VALIDATION', 'NOT_FOUND', 'INVALID_STATE'] as const;

/** 다시 해도 같은 결과인 전제 조건 실패. 이 코드에는 "다시 시도" 를 권하지 않는다(사유 + 다음 할 일만). */
export const DETERMINISTIC_ERROR_CODES = ['VALIDATION', 'NOT_FOUND', 'INVALID_STATE'] as const;

const known = (code: string | undefined): code is string => Boolean(code) && (KNOWN_ERROR_CODES as readonly string[]).includes(code as string);

/** 다시 시도할 만한 실패인지(시뮬레이션 실패·타임아웃, 모르는 오류). 전제 조건 실패는 거짓. */
export function isRetryable(code: string | undefined): boolean {
  return !(DETERMINISTIC_ERROR_CODES as readonly string[]).includes(code ?? '');
}

/** 오류 코드 → 사이트 언어(ko/en) 사유. 핸들러 메시지는 보이지 않고, 모르는 코드는 일반 문구. */
export function useReason(): (code: string | undefined) => string {
  const { t } = useI18n();
  return (code) => (known(code) ? t(`partnerLanding.errorCodes.${code}`) : t('partnerLanding.errorCodes.other'));
}

/** 오류 코드 → 사유와 다음 할 일. "다시 시도" 만 권하지 않게 코드마다 다르다. */
export function useFailure(): (code: string | undefined) => { reason: string; next: string } {
  const { t } = useI18n();
  return (code) =>
    known(code)
      ? { reason: t(`partnerLanding.errorCodes.${code}`), next: t(`partnerLanding.nextStep.${code}`) }
      : { reason: t('partnerLanding.errorCodes.other'), next: t('partnerLanding.nextStep.other') };
}
