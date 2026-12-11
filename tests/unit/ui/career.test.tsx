// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';

import { Career } from '@app/pages/Career';

const show = () =>
  render(
    <I18nProvider>
      <MemoryRouter>
        <Career />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('Career', () => {
  it('5개 경력 중심 섹션 제목 순서', () => {
    show();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Career Summary', 'Career Timeline', 'AX Transformation Experience', 'Business Experience',
      'Cross-functional Collaboration',
    ]);
  });
  it('타임라인은 최근순 5구간, AX 는 현재', () => {
    show();
    const items = within(screen.getByTestId('career-timeline')).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    expect(items[0].textContent).toContain('2026.07 ~ 현재');
    expect(items[2].textContent).toContain('2016.08 ~ 2022.12');
  });
  it('관련 프로젝트 영역 및 안내는 제거하고 경력과 About 연결은 유지한다', () => {
    const { container } = show();
    expect(container.querySelector('#career-related')).toBeNull();
    expect(container.querySelector('[aria-labelledby="career-related"]')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Related Projects' })).toBeNull();
    expect(screen.queryByText(/공개 프로젝트는 실제 업무 도구를 합성 데이터로 독립 재구현/)).toBeNull();
    expect(screen.queryByRole('heading', { name: /관련 프로젝트$/ })).toBeNull();
    expect(screen.getAllByText('DMAC INTERNATIONAL', {exact:true}).length).toBeGreaterThan(0);
    expect(screen.getAllByText('DNSC', {exact:true}).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', {name: /업무 철학 및 관심 직무 보기/}).getAttribute('href')).toBe('/about');
  });
  it('고객 정보 및 내부 자료 비공개 안내만 표시한다', () => {
    show();
    expect(screen.getByText('실제 고객 정보와 내부 자료는 공개하지 않습니다.', { exact: true })).toBeTruthy();
    expect(screen.queryByText(/근무 기업명은 공개 요청에 따라 표기|경력은 본인 제공 정보입니다/)).toBeNull();
  });
});
