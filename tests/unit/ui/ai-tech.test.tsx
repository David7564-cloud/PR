// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';

vi.mock('@app/registry', async () => {
  const { COMPLETE, STATUS, makeManifest } = await import('../registry/helpers');
  const e = (id: string, over: Record<string, unknown>) => ({
    ...makeManifest({ ...COMPLETE, id, route: `/demo/${id}`, ...over }), ready: true, sourceDir: 'x', secondaryCategories: [], featured: false, order: 1, lessons: [],
  });
  const L = (s: string) => ({ ko: s, en: s });
  const entries = [
    e('a-demo', { aiUsage: [{ origin: 'original', text: L('원본 AI 문장') }], capabilities: ['prompt-design'] }),
    e('b-demo', { status: { ...STATUS, aiIntegrationMode: 'none' }, capabilities: ['data-processing'] }),
  ];
  return {
    registry: { entries, stats: { stack: [] } },
    findEntry: (id: string | undefined) => entries.find((x) => (x as { id?: string }).id === id),
  };
});
const { AiTechnology } = await import('@app/pages/AiTechnology');
const { gateTally } = await import('@app/pages/ai-tech/gates');

const at = (path: string) =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/ai-technology/:tab?" element={<AiTechnology />} />
        </Routes>
      </MemoryRouter>
    </I18nProvider>,
  );

describe('AI Automation 탭', () => {
  it('AI 활용 3종 구분표: 프로젝트별 행', () => {
    at('/ai-technology/automation');
    const table = screen.getByRole('table', { name: 'AI 활용 3종 구분' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('원본 AI 문장');
    expect(rows[0].textContent).toContain('Mock LLM');
    expect(rows[1].textContent).not.toContain('Mock LLM');
  });
  it('역량 매트릭스는 프로젝트가 있는 역량만 행으로 보인다', () => {
    at('/ai-technology/automation');
    const matrix = screen.getByRole('table', { name: '역량 × 프로젝트 매트릭스' });
    expect(within(matrix).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['프롬프트 설계', '데이터 처리']);
  });
});

describe('Agent Workflow 탭', () => {
  it('AI 보조 고지, 10단계 순서 목록, 단계마다 사람·AI 역할, 실패 사례 3개', () => {
    at('/ai-technology/agent-workflow');
    expect(screen.getByText(/AI 코딩 에이전트와 함께 작성했습니다/)).toBeTruthy();
    const steps = screen.getByRole('list', { name: '작업 절차' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(10);
    expect(within(steps).getAllByText(/^사람:/)).toHaveLength(10);
    expect(within(steps).getAllByText(/^AI:/)).toHaveLength(10);
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.queryByText(/\b(?=[0-9a-f]*\d)[0-9a-f]{7,12}\b/)).toBeNull();
  });
  it('export 허용 목록 사례는 실제로 추가한 세 파일과 그 확인 방법을 적는다', () => {
    at('/ai-technology/agent-workflow');
    expect(screen.getByText(/세 파일\(배포 워크플로 2개와 이관 스크립트\)/)).toBeTruthy();
    expect(screen.getByText(/export 파일 목록 테스트/)).toBeTruthy();
  });
});

describe('Technical Skills 탭', () => {
  it('고지, 레벨 규칙, 레벨별 묶음, 카드 항목', () => {
    at('/ai-technology/skills');
    expect(screen.getByText(/AI 코딩 에이전트와 함께 작성했습니다/)).toBeTruthy();
    expect(screen.getByRole('table', { name: '레벨 기준' })).toBeTruthy();
    const groups = screen.getAllByRole('region', { name: /^(Practical|Hands-on|Familiar|Learning)$/ });
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Practical', 'Hands-on', 'Familiar']);
    const card = screen.getByRole('article', { name: 'React + TypeScript' });
    expect(within(card).getByText('실제 범위')).toBeTruthy();
    expect(within(card).getByText('근거')).toBeTruthy();
    expect(within(card).getByText('한계')).toBeTruthy();
  });
  it('없는 프로젝트(레지스트리에 없는 id)는 링크로 만들지 않는다', () => {
    at('/ai-technology/skills');
    const card = screen.getByRole('article', { name: 'React + TypeScript' });
    expect(within(card).queryAllByRole('link')).toHaveLength(0);
  });
});

describe('System Architecture 탭', () => {
  it('기본은 Business View, 버튼으로 Technical View 로 바꾸면 ?view=technical', async () => {
    at('/ai-technology/architecture');
    const group = screen.getByRole('group', { name: '보기 선택' });
    expect(within(group).getByRole('button', { name: 'Business View' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(screen.getByRole('list', { name: 'Business View' })).getAllByRole('listitem')).toHaveLength(6);
    fireEvent.click(within(group).getByRole('button', { name: 'Technical View' }));
    expect(within(screen.getByRole('list', { name: 'Technical View' })).getAllByRole('listitem')).toHaveLength(7);
    expect(screen.queryByRole('list', { name: 'Business View' })).toBeNull();
  });
  it('?view=technical 로 열면 Technical View', () => {
    at('/ai-technology/architecture?view=technical');
    expect(screen.getByRole('button', { name: 'Technical View' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('Quality Assurance 탭', () => {
  it('검증 방식 5개와 테스트 수 안내, 프로젝트별 표 유지', () => {
    at('/ai-technology/quality');
    const methods = screen.getByRole('list', { name: '검증 방식' });
    expect(within(methods).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('테스트 수는 업무 성과가 아닙니다. 공개 데모가 의도대로 동작하는지 확인한 기록입니다.')).toBeTruthy();
    expect(screen.getByRole('table', { name: '프로젝트별 자동 테스트 기록' })).toBeTruthy();
  });
});

describe('Security & Governance 탭', () => {
  it('게이트 집계: 게이트마다 통과한 프로젝트 수', () => {
    const t = gateTally([
      { gate: { registered: true, publishApproved: true } },
      { gate: { registered: true, publishApproved: false } },
    ] as never);
    expect(t.total).toBe(2);
    expect(t.byGate.find((g) => g.key === 'registered')?.passed).toBe(2);
    expect(t.byGate.find((g) => g.key === 'publishApproved')?.passed).toBe(1);
    expect(t.byGate).toHaveLength(10);
  });
  it('안전장치 8개, 게이트 표 10행, AI 이용 원칙 4개', () => {
    at('/ai-technology/governance');
    expect(within(screen.getByRole('list', { name: '공개 안전장치' })).getAllByRole('listitem')).toHaveLength(8);
    const table = screen.getByRole('table', { name: /공개 게이트 통과 현황/ });
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(10);
    expect(within(screen.getByRole('list', { name: 'AI 이용 원칙' })).getAllByRole('listitem')).toHaveLength(4);
  });
  it('일반화 원칙은 사용자가 승인한 문장이다(2026-12-06)', () => {
    at('/ai-technology/governance');
    expect(screen.getByRole('list', { name: 'AI 이용 원칙' }).textContent).toContain('프로젝트 설명과 데모는 일반화한 문장으로 쓰고, 경력의 회사명은 본인이 공개를 승인한 표기만 쓴다.');
  });
  it('게이트 설명은 운영 빌드(공개 승인 제외 9단계)와 최종 export(공개 승인)를 나눈다', () => {
    at('/ai-technology/governance');
    const list = screen.getByRole('list', { name: '공개 안전장치' });
    expect(list.textContent).toContain('공개 승인을 뺀 9단계');
    expect(list.textContent).toContain('최종 공개 export');
  });
});
