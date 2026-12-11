// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';

vi.mock('@app/registry', async () => {
  const { COMPLETE, makeManifest } = await import('../registry/helpers');
  const e = (id: string) => ({ ...makeManifest({ ...COMPLETE, id, route: `/demo/${id}`, title: { ko: `제목 ${id}`, en: `Title ${id}` } }), ready: true, sourceDir: 'x', secondaryCategories: [], featured: false, order: 1, lessons: [] });
  return { registry: { entries: ['agent-office', 'launch-calendar', 'partner-outreach', 'revenue-analytics', 'market-watch'].map(e), stats: {} } };
});
const { Home } = await import('@app/pages/Home');

const show = () =>
  render(
    <I18nProvider>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Home', () => {
  it('성과 카드의 반복 안내 문구를 표시하지 않는다', () => {
    const { container } = show();
    expect(container.querySelector('.outcome-note')).toBeNull();
    expect(screen.queryByText(/실제 업무 성과는 본인 제공 수치입니다|본인 제공 수치 · 독립 검증 전/)).toBeNull();
  });
  it('제목·경력 요약 3구간·경력 기간', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('사업을 이해하고,\nAI로 업무를 개선합니다.');
    expect(screen.getByText(/AI 기반 업무 도구를 기획>구현>배포>운영합니다\./)).toBeTruthy();
    const summary = screen.getByTestId('career-summary');
    expect(within(summary).getAllByRole('listitem')).toHaveLength(5);
    expect(summary.textContent).toContain('2016.08');
    expect(summary.textContent).toContain('19년 8개월');
  });
  it('대표 프로젝트는 profile.featured 순서 3개', () => {
    show();
    const cards = within(screen.getByTestId('featured')).getAllByTestId('project-card');
    expect(cards.map((c) => c.getAttribute('data-id'))).toEqual(['launch-calendar', 'partner-outreach', 'revenue-analytics']);
  });
  it('대표 프로젝트 버튼은 스크롤 뒤 대표 프로젝트 제목으로 초점을 옮긴다', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    show();
    fireEvent.click(screen.getByRole('button', { name: '대표 프로젝트' }));
    expect(scroll).toHaveBeenCalled();
    const heading = screen.getByRole('heading', { level: 2, name: '대표 프로젝트' });
    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
  });
  it('숫자 타일·ROI 계산기가 없다', () => {
    show();
    expect(screen.queryByTestId('stat-automations')).toBeNull();
    expect(screen.queryByTestId('roi-base-savedHours')).toBeNull();
  });
});
