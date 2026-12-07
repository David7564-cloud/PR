// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { downloadCsv } from '@shared/demo-kit/csv';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { DailyTab } from '../src/DailyTab';
import { buildAnalysis, defaultView } from '../src/useFilters';
import { CATALOG, row } from './helpers';

vi.mock('@shared/demo-kit/csv', async (importOriginal) => ({ ...(await importOriginal<typeof import('@shared/demo-kit/csv')>()), downloadCsv: vi.fn() }));

const ROWS = [row('2026-06-01', 'ttl-001', 'ch-dom', 100, 2, 'pm-card', 1, 20), row('2026-06-03', 'ttl-001', 'ch-dom', 30)];

describe('DailyTab', () => {
  it('최근 날짜가 위, 순액 열, CSV 파일 이름', () => {
    const view = { ...defaultView(), range: 'custom' as const, from: '2026-06-01', to: '2026-06-03' };
    render(
      <I18nProvider>
        <DailyTab analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-30')} seed={42} />
      </I18nProvider>,
    );
    const table = screen.getByRole('table', { name: '일별 상세 (2026-06-01 ~ 2026-06-03)' });
    const body = within(table).getAllByRole('row').slice(1);
    expect(body.map((r) => r.querySelector('td')?.textContent)).toEqual(['2026-06-03', '2026-06-02', '2026-06-01']);
    expect(body[2].textContent).toContain('80');
    fireEvent.click(screen.getByRole('button', { name: '데일리 CSV 내보내기' }));
    expect(vi.mocked(downloadCsv).mock.calls[0][0]).toBe('revenue-analytics-daily-seed-42-2026-06-01-2026-06-03.csv');
    expect(vi.mocked(downloadCsv).mock.calls[0][1].split('\r\n')[0]).toContain('date,amount_virtual,cancel_virtual,net_virtual');
  });
});

describe('DailyTab 값·CSV', () => {
  const view = { ...defaultView(), range: 'custom' as const, from: '2026-06-01', to: '2026-06-03' };
  function renderDaily() {
    render(
      <I18nProvider>
        <DailyTab analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-30')} seed={42} />
      </I18nProvider>,
    );
  }
  it('열마다 그 값: 건수 열은 건수(units), 구매자 수 열은 구매자 수', () => {
    renderDaily();
    const table = screen.getByRole('table', { name: '일별 상세 (2026-06-01 ~ 2026-06-03)' });
    const heads = within(table).getAllByRole('columnheader').map((h) => (h.textContent ?? '').replace(/[^\p{L}\p{N}() ]/gu, '').trim());
    const row0601 = within(table).getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent)).find((c) => c[0] === '2026-06-01');
    const byHead = Object.fromEntries(heads.map((h, i) => [h, row0601?.[i]]));
    // 06-01: 금액 100, 2건, 구매자 1, 취소 20
    expect(byHead).toEqual({ 날짜: '2026-06-01', '금액(가상)': '100', '취소 금액': '20', 순액: '80', 건수: '2', '구매자 수': '1', '콘텐츠 수': '1' });
  });
  it('CSV 는 toCsv 형식(CRLF, 마지막 줄도 CRLF)이고 둘째 줄이 최신 날짜', () => {
    vi.mocked(downloadCsv).mockClear();
    renderDaily();
    fireEvent.click(screen.getByRole('button', { name: '데일리 CSV 내보내기' }));
    const csv = vi.mocked(downloadCsv).mock.calls[0][1];
    expect(csv.endsWith('\r\n')).toBe(true);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(5);
    expect(lines[1].startsWith('2026-06-03,')).toBe(true);
    expect(lines[3]).toBe('2026-06-01,100,20,80,2,1,1');
  });
});
