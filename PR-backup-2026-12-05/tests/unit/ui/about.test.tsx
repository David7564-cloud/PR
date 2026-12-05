// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { About } from '@app/pages/About';

describe('About', () => {
  it('원칙·관심 직무·GitHub·버전·갱신일, 이력서 버튼·메일 없음', () => {
    const { container } = render(
      <I18nProvider>
        <MemoryRouter>
          <About />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'About & Contact' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /GitHub/ }).getAttribute('href')).toMatch(/^https:\/\/github\.com\//);
    expect(screen.getByText(/포트폴리오 버전 2\.0\.0/)).toBeTruthy();
    expect(screen.getByText(/마지막 갱신 2026-12-01/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /이력서|Resume/ })).toBeNull();
    expect(container.innerHTML).not.toMatch(/mailto:/i);
  });
});
