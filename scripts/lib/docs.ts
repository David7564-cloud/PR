import type { RegistryEntry, RegistryFile } from '@shared/registry/aggregate';
import { CONTRIBUTION_KEYS, OWN_CONTRIBUTION_KEYS, type ContributionKey } from '@shared/registry/constants';
import type { Localized } from '@shared/registry/schema';

export interface PackageInfo { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }

export const GENERATED_NOTE = '<!-- 이 문서는 `npm run docs` 가 manifest 에서 생성한다. 직접 고치지 말고 manifest 를 고친 뒤 다시 생성한다. -->';

const TYPE_LABEL = { 'live-demo': '라이브 데모', 'case-study': '사례 카드' } as const;
const AI_ORIGIN = { original: '원래 업무에 있던 활용', added: '포트폴리오 재구현 때 추가' } as const;
const WORKFLOW_STEPS = [
  ['input', '입력'],
  ['processing', '처리'],
  ['agent', 'AI·규칙'],
  ['validation', '검증'],
  ['output', '출력'],
  ['feedback', '피드백'],
] as const;
const NO_AI = '런타임 AI 기능 없음. AI 는 설계·개발 단계(AI 코딩 에이전트)에서만 활용했다.';
const PURPOSE: Record<string, string> = {
  react: 'UI',
  'react-dom': 'UI 렌더링',
  'react-router-dom': '라우팅(HashRouter)',
  zod: 'manifest 검증(빌드 시점)',
  'idb-keyval': '브라우저 저장소(IndexedDB)',
  vite: '개발 서버·번들러',
  '@vitejs/plugin-react': 'Vite React 플러그인',
  typescript: '타입 검사',
  tsx: 'TS 스크립트 실행',
  vitest: '단위 테스트',
  jsdom: '단위 테스트 DOM',
  'fake-indexeddb': '단위 테스트 IndexedDB',
  '@testing-library/react': '컴포넌트 테스트',
  '@testing-library/dom': '컴포넌트 테스트',
  '@playwright/test': 'E2E·스크린샷',
  '@types/node': '타입 정의',
  '@types/react': '타입 정의',
  '@types/react-dom': '타입 정의',
  'subset-font': '폰트 서브셋(개발용)',
};

/** 표 칸 안의 `|` 와 줄바꿈을 막는다. */
export const cell = (s: string): string => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const bullets = (items: Localized[]): string => (items.length ? items.map((i) => `- ${i.ko}`).join('\n') : '- 없음');

const CONTRIBUTION_LABEL: Record<ContributionKey, string> = {
  problem: '문제 정의', requirements: '요구사항', design: '설계 선택', rules: '업무 규칙',
  aiAssisted: 'AI 지원 구현', verification: '본인 검증', rebuild: '공개용 독립 재구현(AI 코딩 에이전트 작성)', unverified: '확인되지 않은 부분',
};
export function contributionSections(e: RegistryEntry): string[] {
  if (CONTRIBUTION_KEYS.every((k) => e.contribution[k].length === 0)) return [bullets([]), ''];
  return CONTRIBUTION_KEYS.flatMap((k) => (e.contribution[k].length ? [`### ${CONTRIBUTION_LABEL[k]}`, '', bullets(e.contribution[k]), ''] : []));
}
function ownItems(e: RegistryEntry): Localized[] {
  return OWN_CONTRIBUTION_KEYS.flatMap((k) => e.contribution[k]);
}

function featureState(e: RegistryEntry, kind: 'live' | 'simulated'): string {
  if (e.type === 'case-study') return kind === 'live' ? '원래 운영됨' : '설계만';
  return kind === 'live' ? '실제 동작' : '시뮬레이션';
}

export function aiLines(e: RegistryEntry): string {
  if (e.aiUsage.length === 0) return `- ${NO_AI}`;
  return e.aiUsage.map((a) => `- [${AI_ORIGIN[a.origin]}] ${a.text.ko}`).join('\n');
}

function architectureLines(e: RegistryEntry): string {
  if (!e.architecture) return '- 구조도 없음';
  const label = new Map(e.architecture.nodes.map((n) => [n.id, n.label.ko]));
  return [
    `- 구성 요소: ${e.architecture.nodes.map((n) => n.label.ko).join(', ')}`,
    ...e.architecture.edges.map(([a, b]) => `- ${label.get(a)} → ${label.get(b)}`),
  ].join('\n');
}

function testLine(e: RegistryEntry): string {
  if (e.tests) return `- 단위 테스트 ${e.tests.unit}건 · E2E ${e.tests.e2e}건 (갱신 ${e.tests.updated})`;
  return e.type === 'case-study' ? '- 사례 카드라 데모·테스트가 없다.' : '- 기록 없음';
}

export function renderProjectSpec(e: RegistryEntry): string {
  return [
    GENERATED_NOTE,
    '',
    `# ${e.title.ko} (${e.title.en})`,
    '',
    `- 유형: ${TYPE_LABEL[e.type]}`,
    `- 카테고리: ${[e.category, ...e.secondaryCategories].join(', ')}`,
    ...(e.route ? [`- 데모 경로: \`#${e.route}\``] : []),
    `- 기술: ${e.stack.join(', ')}`,
    '',
    '## 요약', '', e.summary.ko, '',
    '## 문제', '', e.problem.ko, '',
    '## 해결', '', e.solution.ko, '',
    '## 기능', '', '| 기능 | 상태 | 자동화 |', '|---|---|---|',
    ...e.features.map((f) => `| ${cell(f.label.ko)} | ${featureState(e, f.kind)} | ${e.automations.includes(f.id) ? '예' : ''} |`),
    '',
    '## 처리 흐름', '', '| 단계 | 내용 |', '|---|---|',
    ...WORKFLOW_STEPS.map(([k, label]) => `| ${label} | ${cell(e.workflow[k].ko)} |`),
    '',
    '## AI 활용', '', aiLines(e), '',
    '## 기여 구분', '',
    ...contributionSections(e),
    '## 구조', '', architectureLines(e), '',
    '## 테스트', '', testLine(e), '',
    '## 배운 점', '', bullets(e.lessons), '',
  ].join('\n');
}

export function renderSpecIndex(file: RegistryFile): string {
  return [
    GENERATED_NOTE,
    '',
    '# 프로젝트별 기능 명세',
    '',
    '공개 빌드에 포함되는 프로젝트(게이트 통과)만 싣는다.',
    '',
    '| 프로젝트 | 유형 | 문서 |',
    '|---|---|---|',
    ...file.entries.map((e) => `| ${cell(e.title.ko)} | ${TYPE_LABEL[e.type]} | [${e.id}.md](./${e.id}.md) |`),
    '',
  ].join('\n');
}

export function renderTechStack(file: RegistryFile, pkg: PackageInfo): string {
  const rows = (deps: Record<string, string> | undefined, kind: string) =>
    Object.keys(deps ?? {})
      .sort()
      .map((name) => `| ${name} | ${deps![name]} | ${kind} | ${PURPOSE[name] ?? '-'} |`);
  const usedBy = (name: string) => file.entries.filter((e) => e.stack.includes(name)).map((e) => e.title.ko).join(', ');
  return [
    GENERATED_NOTE,
    '',
    '# 기술 스택',
    '',
    '## 플랫폼 (package.json)',
    '',
    '| 패키지 | 버전 범위 | 구분 | 용도 |',
    '|---|---|---|---|',
    ...rows(pkg.dependencies, '런타임'),
    ...rows(pkg.devDependencies, '개발'),
    '',
    '## 프로젝트별 기술 (manifest `stack`)',
    '',
    '| 기술 | 프로젝트 수 | 프로젝트 |',
    '|---|---|---|',
    ...file.stats.stack.map((s) => `| ${cell(s.name)} | ${s.count} | ${cell(usedBy(s.name))} |`),
    '',
    '## 쓰지 않는 것',
    '',
    '- 외부 API·AI 서비스·CDN·웹 폰트 서비스·분석 도구를 쓰지 않는다. 외부 연동은 브라우저 안 Mock API 와 결정적 MockLLM 으로만 시연한다.',
    '- 서버가 없다. 정적 파일만으로 동작하고 CSP 가 같은 출처 밖 연결을 막는다.',
    '',
  ].join('\n');
}

function aiSummary(e: RegistryEntry, lang: 'ko' | 'en'): string {
  // 원래 업무 문구가 이미 '원본:'·'Original:' 로 시작하면 아래 머리말과 겹치지 않게 뗀다.
  const orig = e.aiUsage.filter((a) => a.origin === 'original').map((a) => a.text[lang].replace(/^(원본|Original):\s*/, ''));
  const added = e.aiUsage.filter((a) => a.origin === 'added').map((a) => a.text[lang]);
  if (orig.length === 0 && added.length === 0) {
    return lang === 'ko' ? '런타임 AI 없음(설계·개발 단계에서 AI 코딩 에이전트 활용)' : 'No runtime AI (AI coding agents used for design and development)';
  }
  const parts: string[] = [];
  if (orig.length) parts.push(`${lang === 'ko' ? '원래 업무' : 'Original'}: ${orig.join('; ')}`);
  if (added.length) parts.push(`${lang === 'ko' ? '재구현 때 추가' : 'Added in rebuild'}: ${added.join('; ')}`);
  return parts.join(' / ');
}

export function renderResumeSnippets(file: RegistryFile): string {
  const blocks = file.entries.flatMap((e) => [
    `## ${e.title.ko} (${e.title.en})`,
    '',
    `- 형태: ${e.type === 'live-demo' ? '합성 데이터로 독립 재구현한 라이브 데모' : '사례 소개(데모 없음)'}`,
    `- 한 줄: ${e.summary.ko}`,
    `- 직접 한 일: ${ownItems(e).map((x) => x.ko).join('; ') || '-'}`,
    `- AI: ${aiSummary(e, 'ko')}`,
    `- 기술: ${e.stack.join(', ')}`,
    '',
    '**English**',
    '',
    `- Format: ${e.type === 'live-demo' ? 'Live demo rebuilt independently on synthetic data' : 'Case study (no demo)'}`,
    `- One line: ${e.summary.en}`,
    `- My role: ${ownItems(e).map((x) => x.en).join('; ') || '-'}`,
    `- AI: ${aiSummary(e, 'en')}`,
    `- Stack: ${e.stack.join(', ')}`,
    '',
  ]);
  return [
    GENERATED_NOTE,
    '',
    '# 이력서용 프로젝트 소개 문구',
    '',
    '> manifest 내용만으로 만든다. 검증할 수 없는 실제 업무 성과·수치는 쓰지 않는다. 데모의 데이터는 모두 가상으로 생성한 것이다.',
    '',
    ...blocks,
  ].join('\n');
}

function caseScope(e: RegistryEntry): string {
  if (e.features.every((f) => f.kind === 'simulated')) return '설계 단계까지입니다. 구현·운영되지 않았습니다.';
  if (e.features.some((f) => f.kind === 'simulated')) return '"원래 운영됨"으로 표시한 기능만 운영되었고 나머지는 설계 단계입니다.';
  return '사례에 적은 기능은 원래 업무에서 운영되었습니다.';
}

export function renderInterviewGuide(file: RegistryFile): string {
  const blocks = file.entries.flatMap((e) => [
    `## ${e.title.ko}`,
    '',
    '### 30초 설명', '', e.summary.ko, '',
    '### 문제 → 해결', '', `- 문제: ${e.problem.ko}`, `- 해결: ${e.solution.ko}`, '',
    '### 내가 한 일', '', bullets(ownItems(e)), '',
    '### AI 가 한 일과 출처', '', bullets(e.contribution.aiAssisted), aiLines(e), '',
    '### 재구현하면서 더한 것', '', bullets(e.contribution.rebuild), '',
    '### 배운 점', '', bullets(e.lessons), '',
    '### 예상 질문', '',
    ...(e.type === 'live-demo'
      ? [
          '- 실제 데이터 없이 어떻게 보여 주나요? → 시드 기반 합성 데이터와 정상·오류·빈 데이터 시나리오로 같은 흐름을 재현합니다(화면 위쪽 배너에 시드 표시).',
          `- 결과는 어떻게 검증하나요? → ${e.workflow.validation.ko}`,
          `- 테스트는 얼마나 있나요? → ${e.tests ? `단위 ${e.tests.unit}건, E2E ${e.tests.e2e}건` : '기록 없음'}`,
        ]
      : [
          '- 왜 데모가 없나요? → 일반화해서 문제 → 해결 → 구조만 소개하는 사례입니다. 원본 코드·데이터는 쓰지 않았습니다.',
          `- 어디까지 실제로 했나요? → ${caseScope(e)}`,
        ]),
    '',
  ]);
  return [
    GENERATED_NOTE,
    '',
    '# 면접용 프로젝트 설명 자료',
    '',
    '> manifest 내용만으로 만든다. 실제 업무 성과·수치를 말하지 않고, AI 활용은 원래 업무에 있던 것과 재구현 때 더한 것을 구분해서 말한다.',
    '',
    ...blocks,
  ].join('\n');
}

/** 저장소 기준 경로 → 내용. 순서: 프로젝트별 명세(레지스트리 순) → 색인 → 기술 스택 → career 2종. */
export function renderDocs(file: RegistryFile, pkg: PackageInfo): Map<string, string> {
  const docs = new Map<string, string>();
  for (const e of file.entries) docs.set(`docs/specs/${e.id}.md`, renderProjectSpec(e));
  docs.set('docs/specs/README.md', renderSpecIndex(file));
  docs.set('docs/tech-stack.md', renderTechStack(file, pkg));
  docs.set('docs/career/resume-snippets.md', renderResumeSnippets(file));
  docs.set('docs/career/interview-guide.md', renderInterviewGuide(file));
  return docs;
}
