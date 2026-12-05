import type { Manifest } from '@shared/registry/schema';
import type { ProjectCandidate, RankedCandidate, RouteResult } from './domain';

/** MockLLM task 이름. 규칙 본체는 scoreCandidates(실제 LLM 호출 없음). */
export const ROUTE_TASK = 'agent-office.route';
/** 이 점수 미만이면 대상 없음. 키워드 하나(2점)만으로는 고르지 않는다. */
export const MIN_SCORE = 3;
export const TOP_N = 5;
export const WEIGHTS = { keyword: 2, primaryCategory: 3, secondaryCategory: 1, stack: 1, context: 3 } as const;

/**
 * 지시문의 말 → 분야(manifest category). ko·en 을 함께 둔다.
 * 실제 업무 용어가 아니라 임의로 고른 일반 단어이며, 접두어 일치(tokenMatches)로 활용형도 잡는다.
 */
export const INTENTS: Readonly<Record<string, readonly string[]>> = {
  'business-ops': ['일정', '캘린더', '칸반', '보드', '마감', 'schedule', 'calendar', 'kanban', 'board', 'deadline'],
  analytics: ['매출', '점유율', '추이', '지표', '대시보드', 'revenue', 'share', 'trend', 'metric', 'dashboard'],
  monitoring: ['모니터', '랭킹', '순위', '감시', '수집', 'monitor', 'ranking', 'watch', 'collect'],
  'ai-workflow': ['메일', '초안', '발굴', '파트너', '온보딩', 'mail', 'email', 'draft', 'outreach', 'onboarding'],
  'ai-agents': ['에이전트', '세션', '라우팅', '오케스트', 'agent', 'session', 'routing', 'orchestration'],
  'web-apps': ['랜딩', '신청', '유입', 'qr', 'landing', 'signup', 'referral'],
  'content-automation': ['뉴스', '회의록', '추출', 'news', 'meeting', 'extract'],
};

/** 어느 프로젝트에나 나오는 흔한 말. 점수에서 뺀다(활용형 포함). */
export const STOPWORDS: readonly string[] = [
  '확인', '정리', '부탁', '해줘', '주세요', '그리고', '데모', '프로젝트', '화면', '기능', '관련', '내용', '전체', '보여', '알려',
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'into', 'our', 'are', 'was', 'you', 'your', 'please', 'can', 'could',
  'all', 'its', 'out', 'new', 'about', 'demo', 'project', 'check', 'show', 'make', 'list', 'some', 'them', 'then', 'also',
  'what', 'how', 'me', 'on', 'in', 'to', 'of', 'at', 'by', 'as', 'is', 'it', 'be', 'or', 'an', 'up',
];

const HANGUL = /[가-힣]/;

/** NFKC·소문자로 바꾸고 글자·숫자가 아닌 곳에서 나눈다. 2자 이상, 처음 나온 순서대로 중복 제거. */
export function tokenize(text: string): string[] {
  const out = new Set<string>();
  for (const t of text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (t.length >= 2) out.add(t);
  }
  return [...out];
}

/** 같은 말이거나, 짧은 쪽이 긴 쪽의 접두어(한글 2자·영문 4자 이상)면 일치. "일정이" ↔ "일정", "boards" ↔ "board". */
export function tokenMatches(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const min = HANGUL.test(short) ? 2 : 4;
  return short.length >= min && long.startsWith(short);
}

/** 지시문에서 점수에 쓸 말(불용어와 그 활용형 제외). */
export function instructionWords(instruction: string): string[] {
  return tokenize(instruction).filter((w) => !STOPWORDS.some((s) => tokenMatches(w, s)));
}

export function detectIntents(words: readonly string[]): string[] {
  return Object.keys(INTENTS).filter((cat) => INTENTS[cat].some((k) => words.some((w) => tokenMatches(w, k))));
}

type ManifestLike = Pick<
  Manifest,
  'id' | 'title' | 'summary' | 'category' | 'secondaryCategories' | 'stack' | 'features' | 'automations' | 'tests'
>;

/** manifest(또는 레지스트리 항목) → 라우팅 후보. */
export function toCandidate(m: ManifestLike): ProjectCandidate {
  return {
    id: m.id,
    title: { ko: m.title.ko, en: m.title.en },
    category: m.category,
    secondaryCategories: [...m.secondaryCategories],
    stack: [...m.stack],
    text: [m.title.ko, m.title.en, m.summary.ko, m.summary.en, ...m.features.flatMap((f) => [f.label.ko, f.label.en])].join(' '),
    featureCount: m.features.length,
    automationCount: m.automations.length,
    tests: m.tests ? { unit: m.tests.unit, e2e: m.tests.e2e } : null,
  };
}

/**
 * 결정적 라우팅 점수(결정 A2). 같은 지시·후보·맥락이면 항상 같은 결과.
 * 키워드 2/개 · 주 분야 3 · 보조 분야 1/개 · 기술 1/개 · 세션 맥락 3. 점수 내림차순, 동점은 id 오름차순, 상위 5개.
 */
export function scoreCandidates(instruction: string, candidates: readonly ProjectCandidate[], contextId: string | null = null): RouteResult {
  const words = instructionWords(instruction);
  const intents = detectIntents(words);
  const ranked: RankedCandidate[] = candidates
    .map((c) => {
      const bag = tokenize(c.text);
      const matched = words.filter((w) => bag.some((b) => tokenMatches(w, b)));
      const stackWords = c.stack.flatMap((s) => tokenize(s));
      const breakdown = {
        keyword: matched.length * WEIGHTS.keyword,
        category:
          (intents.includes(c.category) ? WEIGHTS.primaryCategory : 0) +
          c.secondaryCategories.filter((s) => intents.includes(s)).length * WEIGHTS.secondaryCategory,
        stack: words.filter((w) => stackWords.includes(w)).length * WEIGHTS.stack,
        context: c.id === contextId ? WEIGHTS.context : 0,
      };
      const score = breakdown.keyword + breakdown.category + breakdown.stack + breakdown.context;
      return { id: c.id, title: c.title, score, breakdown, matched };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, TOP_N);
  const top = ranked[0];
  return { ranked, selectedId: top && top.score >= MIN_SCORE ? top.id : null, intents };
}
