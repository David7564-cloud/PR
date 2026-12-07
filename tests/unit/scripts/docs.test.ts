import { describe, expect, it } from 'vitest';
import { computeStats, type RegistryEntry, type RegistryFile } from '@shared/registry/aggregate';
import { parseManifest } from '@shared/registry/schema';
import {
  cell,
  contributionSections,
  GENERATED_NOTE,
  renderDocs,
  renderInterviewGuide,
  renderProjectSpec,
  renderResumeSnippets,
  renderTechStack,
} from '../../../scripts/lib/docs';
import { makeManifest } from '../registry/helpers';

function entry(over: Record<string, unknown>): RegistryEntry {
  const r = parseManifest(makeManifest(over));
  if (!r.ok) throw new Error(r.errors.join());
  return { ...r.manifest, ready: true, sourceDir: 'projects/x' };
}
const fileOf = (entries: RegistryEntry[]): RegistryFile => ({ mode: 'production', entries, stats: computeStats(entries) });

const demo = entry({ id: 'demo-a', route: '/demo/demo-a', tests: { unit: 3, e2e: 1, updated: '2026-11-30' } });
const kase = entry({ id: 'case-a', type: 'case-study', route: undefined, aiUsage: [], automations: [] });
const designOnly = entry({
  id: 'case-d',
  type: 'case-study',
  route: undefined,
  aiUsage: [],
  automations: [],
  features: [{ id: 'f', kind: 'simulated', label: { ko: '설계 기능', en: 'Designed feature' } }],
});

describe('renderProjectSpec', () => {
  it('생성 표시·섹션·기능 상태·자동화·AI 출처를 쓴다', () => {
    const md = renderProjectSpec(demo);
    expect(md.startsWith(GENERATED_NOTE)).toBe(true);
    for (const h of ['## 요약', '## 문제', '## 해결', '## 기능', '## 처리 흐름', '## AI 활용', '## 기여 구분', '## 구조', '## 테스트', '## 배운 점']) {
      expect(md, h).toContain(h);
    }
    expect(md).toContain('- 데모 경로: `#/demo/demo-a`');
    expect(md).toContain('| Live feature (ko) | 실제 동작 | 예 |');
    expect(md).toContain('| Simulated feature (ko) | 시뮬레이션 |  |');
    expect(md).toContain('- [포트폴리오 재구현 때 추가] AI (ko)');
    expect(md).toContain('- 단위 테스트 3건 · E2E 1건 (갱신 2026-11-30)');
    expect(md.endsWith('\n')).toBe(true);
  });
  it('사례 카드는 데모 경로 없이 "원래 운영됨/설계만" 과 "런타임 AI 없음" 을 쓴다', () => {
    const md = renderProjectSpec(kase);
    expect(md).not.toContain('데모 경로');
    expect(md).toContain('| Live feature (ko) | 원래 운영됨 |  |');
    expect(md).toContain('| Simulated feature (ko) | 설계만 |  |');
    expect(md).toContain('- 런타임 AI 기능 없음.');
    expect(md).toContain('- 사례 카드라 데모·테스트가 없다.');
  });
  it('표 칸의 | 와 줄바꿈을 막는다', () => {
    expect(cell('a|b\nc')).toBe('a\\|b c');
  });
});

describe('career 문서', () => {
  it('이력서 문구는 형태·AI 출처를 정직하게 나눠 쓴다(ko/en)', () => {
    const md = renderResumeSnippets(fileOf([demo, kase]));
    expect(md).toContain('검증할 수 없는 실제 업무 성과·수치는 쓰지 않는다');
    expect(md).toContain('- 형태: 합성 데이터로 독립 재구현한 라이브 데모');
    expect(md).toContain('- AI: 재구현 때 추가: AI (ko)');
    expect(md).toContain('- 형태: 사례 소개(데모 없음)');
    expect(md).toContain('- AI: 런타임 AI 없음(설계·개발 단계에서 AI 코딩 에이전트 활용)');
    expect(md).toContain('- One line: Summary (en)');
    expect(md).toContain('- AI: No runtime AI (AI coding agents used for design and development)');
  });
  it('AI 활용 문구가 이미 원본:/Original: 로 시작하면 머리말을 두 번 쓰지 않는다', () => {
    const e = entry({
      id: 'demo-o',
      route: '/demo/demo-o',
      aiUsage: [
        { origin: 'original', text: { ko: '원본: 추출 에이전트', en: 'Original: an extraction agent' } },
        { origin: 'original', text: { ko: '점수 계산', en: 'a score' } },
        { origin: 'added', text: { ko: '데모: 규칙 기반 시뮬레이션', en: 'Demo: rule-based simulation' } },
      ],
    });
    const md = renderResumeSnippets(fileOf([e]));
    expect(md).toContain('- AI: 원래 업무: 추출 에이전트; 점수 계산 / 재구현 때 추가: 데모: 규칙 기반 시뮬레이션');
    expect(md).toContain('- AI: Original: an extraction agent; a score / Added in rebuild: Demo: rule-based simulation');
    expect(md).not.toContain('원본:');
    expect(md).not.toContain('Original: Original:');
  });
  it('면접 자료는 라이브 데모·운영 사례·설계 사례의 예상 질문을 다르게 쓴다', () => {
    const md = renderInterviewGuide(fileOf([demo, kase, designOnly]));
    expect(md).toContain('- 테스트는 얼마나 있나요? → 단위 3건, E2E 1건');
    expect(md).toContain('"원래 운영됨"으로 표시한 기능만 운영되었고 나머지는 설계 단계입니다.');
    expect(md).toContain('설계 단계까지입니다. 구현·운영되지 않았습니다.');
  });
});

describe('renderTechStack / renderDocs', () => {
  it('package.json 버전과 manifest 기술별 프로젝트를 표로 쓴다', () => {
    const md = renderTechStack(fileOf([demo, kase]), { dependencies: { react: '^18.3.1' }, devDependencies: { vitest: '^2.1.8' } });
    expect(md).toContain('| react | ^18.3.1 | 런타임 | UI |');
    expect(md).toContain('| vitest | ^2.1.8 | 개발 | 단위 테스트 |');
    expect(md).toContain('| React | 2 | Sample (ko), Sample (ko) |');
  });
  it('문서 경로 목록', () => {
    expect([...renderDocs(fileOf([demo, kase]), {}).keys()]).toEqual([
      'docs/specs/demo-a.md',
      'docs/specs/case-a.md',
      'docs/specs/README.md',
      'docs/tech-stack.md',
      'docs/career/resume-snippets.md',
      'docs/career/interview-guide.md',
    ]);
  });
});

describe('contributionSections', () => {
  it('8키가 모두 비면 없음 한 줄을 쓴다', () => {
    const empty = entry({ contribution: {} });
    expect(contributionSections(empty).join('|')).toContain('- 없음');
  });
  it('내용이 있으면 있는 키만 소제목으로 쓴다', () => {
    const lines = contributionSections(entry({ contribution: { problem: [{ ko: '문제 하나', en: 'One' }] } })).join('|');
    expect(lines).toContain('### 문제 정의');
    expect(lines).not.toContain('- 없음');
  });
});
