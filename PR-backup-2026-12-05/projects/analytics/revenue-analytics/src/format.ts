import { useI18n } from '@shared/i18n/I18nProvider';

/** 증감률 표시: +12.5% / -3.0% / 비교 불가 — */
export const formatPct = (p: number | null): string => (p === null ? '—' : `${p > 0 ? '+' : ''}${(p * 100).toFixed(1)}%`);
export const formatShare = (p: number): string => `${(p * 100).toFixed(1)}%`;

/** 금액은 "가상 금액" 단위의 정수로만 보인다. 통화 기호를 붙이지 않는다. */
export function useFormat() {
  const { lang } = useI18n();
  const locale = lang === 'ko' ? 'ko-KR' : 'en-US';
  return {
    amount: (v: number) => Math.round(v).toLocaleString(locale),
    compact: (v: number) => v.toLocaleString(locale, { notation: 'compact', maximumFractionDigits: 1 }),
    pct: formatPct,
    share: formatShare,
  };
}
