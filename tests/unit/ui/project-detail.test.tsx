// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';

vi.mock('@app/registry', async () => {
  const { CASE, COMPLETE, STORY, makeManifest } = await import('../registry/helpers');
  const extra = { secondaryCategories: [], featured: false, order: 1, lessons: [], sourceDir: 'x' };
  const L = (s: string) => ({ ko: s, en: s });
  const contribution = { problem: [L('problem')], requirements: [], design: [L('design')], rules: [], aiAssisted: [], verification: [], rebuild: [], unverified: [] };
  const demo = { ...makeManifest({ ...COMPLETE, contribution }), ready: true, ...extra };
  const lean = {
    ...makeManifest({
      ...COMPLETE,
      contribution,
      id: 'lean-demo',
      route: '/demo/lean-demo',
      story: { ...STORY, decisions: [{ decision: L('LeanDecision'), why: L('LeanWhy') }], future: [] },
    }),
    ready: true,
    ...extra,
  };
  const withCase = { ...makeManifest({ ...COMPLETE, contribution, id: 'case-demo', route: '/demo/case-demo', caseStudy: CASE }), ready: true, ...extra };
  const caseWith = (id: string, metricIds: string[]) => ({
    ...makeManifest({ ...COMPLETE, contribution, id, route: `/demo/${id}`, caseStudy: { ...CASE, result: { metricIds, notes: [] } } }),
    ready: true,
    ...extra,
  });
  const cases: Record<string, unknown> = { 'baseline-case': caseWith('baseline-case', ['M05']), 'measured-case': caseWith('measured-case', ['M01']) };
  const bare = { ...makeManifest({ id: 'bare-demo', route: '/demo/bare-demo', contribution: { ...contribution, problem: [], design: [] } }), ready: false, ...extra };
  return {
    registry: { entries: [], stats: {} },
    findEntry: (id: string) =>
      id === 'sample-demo' ? demo : id === 'lean-demo' ? lean : id === 'bare-demo' ? bare : id === 'case-demo' ? withCase : cases[id],
  };
});
const { ProjectDetail } = await import('@app/pages/ProjectDetail');
const { caseResultCards } = await import('@shared/components/CaseStudyView');

const at = (path: string) =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/projects/:id" element={<ProjectDetail />} />
        </Routes>
      </MemoryRouter>
    </I18nProvider>,
  );

const IDS = ['summary', 'context', 'problem', 'contribution', 'decisions', 'solution', 'before-after', 'features', 'demo', 'architecture', 'impact', 'quality', 'limitations', 'future'];

describe('ProjectDetail', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  it('데이터가 있는 섹션만 정해진 순서로 (빈 lessons 는 숨김)', () => {
    const { container } = at('/projects/sample-demo');
    expect([...container.querySelectorAll('.detail-section')].map((s) => s.id)).toEqual(IDS);
  });
  it('목차 버튼 수는 보이는 섹션 수와 같고, 누르면 스크롤', () => {
    at('/projects/sample-demo');
    const buttons = screen.getByRole('navigation', { name: '목차' }).querySelectorAll('button.toc-link');
    expect(buttons).toHaveLength(IDS.length);
    fireEvent.click(buttons[4]);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });
  it('모바일 목차 버튼은 aria-controls 로 목록을 가리킨다', () => {
    at('/projects/sample-demo');
    const nav = screen.getByRole('navigation', { name: '목차' });
    const toggle = nav.querySelector('button.toc-toggle') as HTMLButtonElement;
    const list = nav.querySelector('ol') as HTMLOListElement;
    expect(list.id).not.toBe('');
    expect(toggle.getAttribute('aria-controls')).toBe(list.id);
  });
  it('My Contribution 에 AI 코딩 에이전트 작성 안내가 있다(기여 항목이 없어도)', () => {
    const notice = '재구현 코드와 테스트는 AI 코딩 에이전트가 작성했고';
    at('/projects/sample-demo');
    expect(document.querySelector('#contribution [data-testid="rebuild-note"]')?.textContent).toContain(notice);
  });
  it('story·status 가 없으면 그 섹션들을 숨기고 정리 중 문구를 쓰지 않는다', () => {
    const { container } = at('/projects/bare-demo');
    const ids = [...container.querySelectorAll('.detail-section')].map((s) => s.id);
    expect(ids).toEqual(['summary', 'problem', 'contribution', 'solution', 'features', 'demo', 'architecture', 'impact', 'quality']);
    expect(container.querySelector('#context')).toBeNull();
    expect(container.querySelectorAll('nav button.toc-link')).toHaveLength(ids.length);
    expect(container.textContent).not.toContain('정리 중입니다.');
  });
  it('Business Impact 섹션은 미측정을 밝힌다', () => {
    const { container } = at('/projects/sample-demo');
    expect(container.querySelector('#impact')?.textContent).toContain('미측정');
  });
  it('대안이 있으면 검토한 대안을 보인다', () => {
    const { container } = at('/projects/sample-demo');
    expect(container.querySelector('#decisions')?.textContent).toContain('검토한 대안');
  });
  it('대안이 없는 결정은 검토한 대안 문구를 만들지 않는다', () => {
    const { container } = at('/projects/lean-demo');
    const d = container.querySelector('#decisions')?.textContent ?? '';
    expect(d).toContain('LeanDecision');
    expect(d).not.toContain('검토한 대안');
  });
  it('future 가 빈 배열이면 섹션과 목차 항목이 없다', () => {
    const { container } = at('/projects/lean-demo');
    expect(container.querySelector('#future')).toBeNull();
    expect(screen.getByRole('navigation', { name: '목차' }).textContent).not.toContain('Future');
  });
  it.each(['ai-workflow', 'overview', 'tests', 'stack'])('옛 section=%s 는 여전히 스크롤', (legacy) => {
    at(`/projects/sample-demo?section=${legacy}`);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });
  it('옛 section=ai-workflow 는 solution 요소로 스크롤', () => {
    const spy = vi.spyOn(document, 'getElementById');
    at('/projects/sample-demo?section=ai-workflow');
    expect(spy.mock.calls.some(([x]) => x === 'solution')).toBe(true);
    spy.mockRestore();
  });
});

describe('사례 보기 토글', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  it('caseStudy 가 없으면 토글이 없다', () => {
    at('/projects/sample-demo');
    expect(screen.queryByRole('group', { name: '보기 선택' })).toBeNull();
  });
  it('기본은 개요, 사례 연구를 누르면 사례 섹션과 출처 배지', () => {
    const { container } = at('/projects/case-demo');
    const group = screen.getByRole('group', { name: '보기 선택' });
    expect(within(group).getByRole('button', { name: '프로젝트 개요' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(group).getByRole('button', { name: '사례 연구' }));
    expect([...container.querySelectorAll('.detail-section')].map((s) => s.id)).toEqual([
      'situation', 'task', 'decisions', 'actions', 'result', 'errors', 'learning', 'limits-next',
    ]);
    expect(screen.getAllByText('원본 업무').length).toBeGreaterThan(0);
    expect(screen.getAllByText('공개 재구현').length).toBeGreaterThan(0);
    expect(screen.getByText('업무 성과 측정 안 함')).toBeTruthy();
  });
  it('?view=case 로 열면 사례 보기, 목차도 사례 섹션', () => {
    at('/projects/case-demo?view=case');
    const toc = screen.getByRole('navigation', { name: '목차' });
    expect(toc.textContent).toContain('상황');
    expect(toc.textContent).not.toContain('My Contribution');
  });
  it('사례가 없는 프로젝트에 ?view=case 를 붙여도 개요를 보인다', () => {
    const { container } = at('/projects/sample-demo?view=case');
    expect(container.querySelector('#summary')).not.toBeNull();
  });
});

describe('사례 보기 주소와 결과 카드', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  it('?view=case&section= 딥링크는 사례 보기로 열고, 개요 목차는 view 를 붙이지 않는다', () => {
    const spy = vi.spyOn(document, 'getElementById');
    const deep = at('/projects/case-demo?view=case&section=errors');
    expect(deep.container.querySelector('#errors')).not.toBeNull();
    expect(deep.container.querySelector('#summary')).toBeNull();
    expect(spy.mock.calls.some(([x]) => x === 'errors')).toBe(true);
    spy.mockRestore();
    deep.unmount();

    const Search = () => <output data-testid="search">{useLocation().search}</output>;
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/projects/case-demo']}>
          <Routes>
            <Route
              path="/projects/:id"
              element={
                <>
                  <ProjectDetail />
                  <Search />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </I18nProvider>,
    );
    const toc = screen.getByRole('navigation', { name: '목차' });
    fireEvent.click(within(toc).getByRole('button', { name: 'Business Context' }));
    expect(screen.getByTestId('search').textContent).toBe('?section=context');
    expect(document.querySelector('#summary')).not.toBeNull();
    const group = screen.getByRole('group', { name: '보기 선택' });
    expect(within(group).getByRole('button', { name: '프로젝트 개요' }).getAttribute('aria-pressed')).toBe('true');
  });
  it('개선 후 값이 없는 전후 지표 결과는 개선 전 기준값과 단위, 본인 제공을 밝힌다', () => {
    const { container } = at('/projects/baseline-case?view=case');
    const result = container.querySelector('#result')?.textContent ?? '';
    expect(result).toContain('개선 전 업무 기준');
    expect(result).toContain('60+ 분/일');
    expect(result).toContain('본인 제공');
    expect(result).toContain('측정 안 함');
  });
  it('측정 방법이 있는 실측 결과는 본인 제공만 달고 미제공 라벨은 달지 않는다', () => {
    const { container } = at('/projects/measured-case?view=case');
    const result = container.querySelector('#result')?.textContent ?? '';
    expect(result).toContain('본인 제공');
    expect(result).not.toContain('측정 방법 미제공');
    expect(result).not.toContain('개선 전 업무 기준');
  });
  it('결과 카드는 카드의 지표가 모두 사례 지표 안에 있을 때만 고른다', () => {
    const L = { ko: 'x', en: 'x' };
    const list = [
      { id: 'single', metricIds: ['A'], title: L, detail: L },
      { id: 'pair', metricIds: ['B', 'C'], title: L, detail: L },
      { id: 'other', metricIds: ['D'], title: L, detail: L },
    ];
    expect(caseResultCards(['A', 'B'], list).map((c) => c.id)).toEqual(['single']);
    expect(caseResultCards(['C', 'B'], list).map((c) => c.id)).toEqual(['pair']);
    expect(caseResultCards([], list)).toEqual([]);
  });
});
