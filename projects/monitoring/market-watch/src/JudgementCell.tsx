import { useI18n } from '@shared/i18n/I18nProvider';
import type { MatchResult } from '../match';

/** 취급 판정 배지 + 유사도 점수 + (취급·확인 필요일 때) 가장 닮은 우리 콘텐츠. */
export function JudgementCell({ match }: { match: MatchResult }) {
  const { t } = useI18n();
  return (
    <span className="mw-judge-cell">
      <span className={`mw-judge mw-judge-${match.judgement}`}>{t(`marketWatch.judgement.${match.judgement}`)}</span>
      <small className="muted"> {match.score.toFixed(2)}</small>
      {match.matchName && <small className="muted"> {t('marketWatch.matchedTo', { name: match.matchName })}</small>}
    </span>
  );
}
