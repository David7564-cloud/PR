// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { GeoTab } from '../src/GeoTab';
import { buildAnalysis, defaultView } from '../src/useFilters';
import { CATALOG, row } from './helpers';

const ROWS = [row('2026-06-01', 'ttl-001', 'ch-dom', 741), row('2026-06-01', 'ttl-002', 'ch-intl', 259)];

describe('GeoTab', () => {
  it('채널 비중 문장, 도넛 3개, 국가 × 장르, 요일별 일평균', () => {
    const view = { ...defaultView(), range: 'custom' as const, from: '2026-06-01', to: '2026-06-07' };
    render(
      <I18nProvider>
        <GeoTab analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-30')} catalog={CATALOG} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('ra-geo-share').textContent).toBe('기간 비중: 국내 74.1% · 해외 25.9%');
    for (const title of ['담당자별 금액', '국가별 금액', '장르별 금액', '국가 × 장르 금액', '요일별 일평균 금액']) {
      expect(screen.getAllByText(new RegExp(title)).length, title).toBeGreaterThan(0);
    }
  });
});

describe('GeoTab 값', () => {
  const view = { ...defaultView(), range: 'custom' as const, from: '2026-06-01', to: '2026-06-07' };
  const cellsOf = (name: string) =>
    within(screen.getByRole('table', { name })).getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent));
  function renderGeo() {
    render(
      <I18nProvider>
        <GeoTab analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-30')} catalog={CATALOG} />
      </I18nProvider>,
    );
  }
  it('담당자 도넛은 담당자별 금액', () => {
    renderGeo();
    expect(cellsOf('담당자별 금액').map((c) => c.slice(0, 2))).toEqual([['Demo Manager A', '741'], ['Demo Manager B', '259']]);
  });
  it('요일별 값은 일평균(2026-06-01 월요일 하루뿐이라 월 = 1,000)', () => {
    renderGeo();
    const byDay = Object.fromEntries(cellsOf('요일별 일평균 금액').map(([k, v]) => [k, v]));
    expect(byDay['월']).toBe('1,000');
    expect(byDay['화']).toBe('0');
  });
  it('국가 × 장르 열지도는 칸마다 그 국가·장르 금액', () => {
    renderGeo();
    const heat = within(screen.getByRole('table', { name: '국가 × 장르 금액' }));
    expect(heat.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['국가 / 장르', '게임', '음악']);
    // 한국 파트너 = 게임 콘텐츠 741, 일본 파트너 = 음악 콘텐츠 259
    expect(cellsOf('국가 × 장르 금액')).toEqual([
      ['한국', '741', '0'],
      ['일본', '0', '259'],
    ]);
  });
});
