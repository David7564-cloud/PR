// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';

vi.mock('@app/registry', async () => {
  const { COMPLETE, STORY, makeManifest } = await import('../registry/helpers');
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
  const bare = { ...makeManifest({ id: 'bare-demo', route: '/demo/bare-demo', contribution: { ...contribution, problem: [], design: [] } }), ready: false, ...extra };
  return {
    registry: { entries: [], stats: {} },
    findEntry: (id: string) => (id === 'sample-demo' ? demo : id === 'lean-demo' ? lean : id === 'bare-demo' ? bare : undefined),
  };
});
const { ProjectDetail } = await import('@app/pages/ProjectDetail');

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

const IDS = ['summary', 'context', 'problem', 'contribution', 'decisions', 'solution', 'before-after', 'features', 'demo', 'architecture', 'impact', 'quality', 'limitations', 'lessons', 'future'];

describe('ProjectDetail', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  it('15개 섹션이 정해진 순서로', () => {
    const { container } = at('/projects/sample-demo');
    expect([...container.querySelectorAll('.detail-section')].map((s) => s.id)).toEqual(IDS);
  });
  it('목차 버튼 15개, 누르면 스크롤', () => {
    at('/projects/sample-demo');
    const buttons = screen.getByRole('navigation', { name: '목차' }).querySelectorAll('button.toc-link');
    expect(buttons).toHaveLength(15);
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
  it('story·status 가 없어도 15개 섹션, 정리 중 문구', () => {
    const { container } = at('/projects/bare-demo');
    expect(container.querySelectorAll('.detail-section')).toHaveLength(15);
    expect(container.querySelector('#context')?.textContent).toContain('정리 중입니다.');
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
  it('future 가 빈 배열이면 정리 중 문구', () => {
    const { container } = at('/projects/lean-demo');
    expect(container.querySelector('#future')?.textContent).toContain('정리 중입니다.');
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
