import { useI18n } from '@shared/i18n/I18nProvider';
import type { Agent } from '../domain';

/** 에이전트 표시 이름: "역할 + 글자"(예: 분석 K / Analyst K). 저장소에는 역할·글자만 둔다. */
export function useAgentName(): (agent: Pick<Agent, 'role' | 'letter'>) => string {
  const { t } = useI18n();
  return (agent) => t('agentOffice.agentName', { role: t(`agentOffice.roles.${agent.role}`), letter: agent.letter });
}

const HANGUL = /[가-힣]/;

/**
 * 사람이 입력한 지시·세션 제목처럼 화면 언어와 다를 수 있는 글자의 lang.
 * 한글이 있으면 ko, 없으면 en. 영어 화면의 한국어 지시를 보조 기술이 한국어로 읽게 한다.
 */
export function textLang(text: string): 'ko' | 'en' {
  return HANGUL.test(text) ? 'ko' : 'en';
}
