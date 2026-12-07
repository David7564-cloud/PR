// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { emptyCounts, makeIngest } from '../domain';
import { WeeklyReportView } from '../src/WeeklyReport';
import { CATALOG, june, row } from './helpers';

const ROWS = [...june(17, 30).map((d) => row(d, 'ttl-001', 'ch-dom', 100)), ...june(24, 30).map((d) => row(d, 'ttl-002', 'ch-intl', 50))];

afterEach(() => vi.restoreAllMocks());

describe('WeeklyReportView', () => {
  it('요약·일별·상위·채널·구간·품질, 인쇄 버튼', () => {
    const ingest = makeIngest(2, '2026-07-01T09:00:00.000Z', 'upload', 'a.csv', ROWS, { ...emptyCounts(), duplicate: 1 });
    render(
      <I18nProvider>
        <WeeklyReportView rows={ROWS} catalog={CATALOG} asOf="2026-06-30" latestIngest={ingest} seed={42} />
      </I18nProvider>,
    );
    expect(screen.getByRole('heading', { name: '주간 리포트 · 2026-06-24 ~ 2026-06-30' })).toBeTruthy();
    expect(screen.getByText(/seed 42 · 금액 단위 가상 금액/)).toBeTruthy();
    expect(screen.getByTestId('ra-report-total').textContent).toBe('1,050');
    const kpis = screen.getByTestId('ra-report-kpis');
    expect(kpis.textContent).toContain('2026-06-24 · 150');
    const ddOf = (label: string) => Array.from(kpis.querySelectorAll('dt')).find((dt) => dt.textContent === label)?.nextElementSibling;
    expect(ddOf('ARPPU')?.tagName).toBe('DD');
    expect(ddOf('ARPPU')?.textContent).toBe('75');
    expect(screen.getByText('+50.0%')).toBeTruthy();
    expect(screen.getByRole('table', { name: '일별 합계' }).querySelectorAll('tbody tr')).toHaveLength(7);
    expect(screen.getByRole('table', { name: '상위 콘텐츠 5' }).querySelectorAll('tbody tr')).toHaveLength(2);
    expect(screen.getByRole('table', { name: '유통 채널별 점유율' }).textContent).toContain('66.7%');
    expect(screen.getByText('느린 출발').parentElement?.textContent).toBe('느린 출발 1개');
    expect(screen.getByTestId('ra-report-quality').textContent).toBe(
      '최근 적재(CSV 업로드, 2026-07-01 09:00 UTC): 21행 적재 · 형식 오류 0 · 중복 1 · 이미 적재 0 · 누락일 0',
    );
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: '인쇄' }));
    expect(print).toHaveBeenCalledTimes(1);
  });
});
