// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';

vi.mock('@app/registry', () => ({
  registry: {
    mode: 'production',
    entries: [],
    stats: { projects: 2, liveDemos: 1, caseStudies: 1, categories: 3, features: 4, liveFeatures: 2, simulatedFeatures: 2, automations: 5, stack: [] },
  },
}));

const { Home } = await import('@app/pages/Home');

describe('Home', () => {
  it('자동화 수 타일을 보여 준다', () => {
    render(
      <I18nProvider>
        <MemoryRouter>
          <Home />
        </MemoryRouter>
      </I18nProvider>,
    );
    const tile = screen.getByTestId('stat-automations');
    expect(tile.querySelector('b')?.textContent).toBe('5');
    expect(tile.textContent).toContain('자동화');
  });
});
