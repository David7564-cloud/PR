import { useI18n } from '@shared/i18n/I18nProvider';
import type { Profile } from '@shared/content/schema';
const keywords = {
  "problem-definition": {
    "ko": "문제 발견 · 원인 분석",
    "en": "Problem discovery · root cause"
  },
  "process-redesign": {
    "ko": "업무 구조화 · 자동화",
    "en": "Workflow design · automation"
  },
  "data-analysis": {
    "ko": "지표 정의 · 비교 분석",
    "en": "Metrics · comparative analysis"
  },
  "ai-verification": {
    "ko": "AI 에이전트 · 사람 승인",
    "en": "AI agents · human approval"
  }
};
const shapes: Record<string, string> = {'problem-definition':'M3 3h12v12H3z M15 15l6 6 M7 9h4 M9 7v4','process-redesign':'M3 4h7v6H3z M14 14h7v6h-7z M10 7h7v7 M7 10v7h7','data-analysis':'M3 3v18h18 M7 17v-5 M12 17V8 M17 17V5','ai-verification':'M12 3l8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6z M8 12l3 3 5-6'};
export function CompetencyCard({entry}:{entry:Profile['competencies'][number]}) {
 const {loc}=useI18n(); const key=keywords[entry.id as keyof typeof keywords];
 return <li className="panel competency-card"><svg className="competency-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={shapes[entry.id] || shapes['problem-definition']}/></svg><h3>{loc(entry.title)}</h3>{key&&<p className="competency-key">{loc(key)}</p>}<p className="competency-description">{loc(entry.desc)}</p></li>;
}
