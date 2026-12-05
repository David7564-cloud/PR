// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import ko from '@shared/i18n/ko.json';
import en from '@shared/i18n/en.json';
import { NAV } from '@app/layout/nav';
import { ArchitecturePanel } from '@app/pages/ai-tech/ArchitecturePanel';

describe('푸터 문구', () => {
  it('데모 데이터는 가상, 경력·성과는 본인 제공임을 밝힌다', () => {
    expect(ko.common.disclaimer).toBe('데모 데이터는 모두 가상으로 생성했습니다. 경력과 업무 성과 수치는 본인이 제공한 정보입니다.');
    expect(en.common.disclaimer).toBe('All demo data is synthetic. Career history and work outcome figures are self-reported.');
  });
});

describe('Architecture 메뉴 수', () => {
  it('UI 층 설명의 메뉴 수는 NAV 길이와 같다', () => {
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/ai-technology/architecture?view=technical']}>
          <ArchitecturePanel />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(screen.getByText(`React UI · ${NAV.length}개 메뉴 · 데모 라우트`)).toBeTruthy();
  });
});
