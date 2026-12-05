// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';

vi.mock('@app/registry', async () => {
  const { COMPLETE, makeManifest } = await import('../registry/helpers');
  const e = (id: string) => ({ ...makeManifest({ ...COMPLETE, id, route: `/demo/${id}` }), ready: true, sourceDir: 'x', secondaryCategories: [], featured: false, order: 1, lessons: [] });
  return { registry: { entries: [e('a-demo'), e('b-demo')], stats: {} } };
});
const { Impact } = await import('@app/pages/Impact');

describe('Business Impact', () => {
  it('근거 표·미측정 안내·ROI 계산기', () => {
    render(
      <I18nProvider>
        <MemoryRouter>
          <Impact />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Business Impact' })).toBeTruthy();
    expect(screen.getAllByRole('table')[0].querySelectorAll('tbody tr').length).toBe(2);
    expect(screen.getByText(/측정하지 않았습니다/)).toBeTruthy();
    expect(screen.getByTestId('roi-monthlyHours')).toBeTruthy();
    expect(screen.getAllByRole('heading', { name: 'ROI Simulator' }).length).toBe(1);
    expect(screen.getByRole('region', { name: 'ROI Simulator' })).toBeTruthy();
  });
});
