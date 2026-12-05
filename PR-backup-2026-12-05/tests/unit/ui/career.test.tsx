// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';

vi.mock('@app/registry', () => {
  const ids = ['launch-calendar', 'agent-office', 'revenue-analytics', 'market-watch', 'partner-outreach', 'partner-landing', 'design-review-skill', 'candidate-grading-design'];
  return { registry: { entries: ids.map((id) => ({ id, title: { ko: `제목 ${id}`, en: `Title ${id}` } })), stats: {} } };
});
const { Career } = await import('@app/pages/Career');

const show = () =>
  render(
    <I18nProvider>
      <MemoryRouter>
        <Career />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Career', () => {
  it('8개 섹션 제목 순서', () => {
    show();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Career Summary', 'Career Timeline', 'Business Experience', 'AX Transformation Experience',
      'Cross-functional Collaboration', 'Core Responsibilities', 'Related Projects', 'Professional Direction',
    ]);
  });
  it('타임라인은 최근순 3구간, AX 는 현재', () => {
    show();
    const items = within(screen.getByTestId('career-timeline')).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0].textContent).toContain('2026.07 ~ 현재');
    expect(items[2].textContent).toContain('2016.08 ~ 2022.12');
  });
  it('재구현 안내와 관련 프로젝트 링크', () => {
    show();
    expect(screen.getByText('공개 프로젝트는 실제 업무 도구를 합성 데이터로 독립 재구현한 것입니다. 재구현 코드와 테스트는 AI 코딩 에이전트가 작성했고, 요구사항, 설계 결정, 결과 확인과 공개 승인은 본인이 했습니다.')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: '제목 revenue-analytics' })[0].getAttribute('href')).toBe('/projects/revenue-analytics');
  });
  it('회사명 비공개 안내', () => {
    show();
    expect(screen.getByText(/회사명은 공개하지 않습니다/)).toBeTruthy();
  });
});
