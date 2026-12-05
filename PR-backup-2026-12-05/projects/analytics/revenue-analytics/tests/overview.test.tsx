// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { DEFAULT_FILTERS, emptyCounts, makeIngest, type Filters } from '../domain';
import { formatPct, formatShare } from '../src/format';
import { FilterBar } from '../src/FilterBar';
import { Overview } from '../src/Overview';
import { CATALOG, row } from './helpers';

const ROWS = [
  row('2026-05-01', 'ttl-001', 'mkt-1', 100),
  row('2026-05-02', 'ttl-001', 'mkt-1', 50),
  row('2026-06-01', 'ttl-001', 'mkt-1', 200),
  row('2026-06-01', 'ttl-002', 'mkt-2', 100),
  row('2026-06-02', 'ttl-001', 'mkt-1', 1500, 3),
  row('2026-06-02', 'ttl-002', 'mkt-2', 50, 2),
];

describe('format', () => {
  it('증감률·비중', () => {
    expect([formatPct(0.125), formatPct(-0.03), formatPct(0), formatPct(null)]).toEqual(['+12.5%', '-3.0%', '0.0%', '—']);
    expect(formatShare(0.756)).toBe('75.6%');
  });
});

describe('Overview', () => {
  it('기준일·KPI·대기 안내·품질 경고·차트 2개', () => {
    const ingest = makeIngest(1, '2026-07-01T00:00:00.000Z', 'initial', null, [], { ...emptyCounts(), malformed: 2, existing: 9 });
    render(
      <I18nProvider>
        <Overview rows={ROWS} catalog={CATALOG} asOf="2026-06-02" period={7} latestIngest={ingest} pendingDays={3} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('ra-asof').textContent).toBe('기준일 2026-06-02');
    expect(screen.getByTestId('ra-kpi-total').textContent).toBe('최근 7일 합계1,850가상 금액');
    expect(screen.getByTestId('ra-kpi-day').textContent).toBe('기준일 · 전일 대비1,550+416.7% 비교 값 300');
    expect(screen.getByTestId('ra-kpi-month').textContent).toBe('이번 달 누적(2일) · 전월 대비1,850+1133.3% 비교 값 150');
    expect(screen.getByTestId('ra-pending').textContent).toContain('최근 3일');
    expect(screen.getByTestId('ra-quality').textContent).toContain('2건');
    expect(screen.getByRole('img', { name: /일별 합계 추이/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: /유통 채널별 점유율/ })).toBeTruthy();
  });
  it('대기 일수 0·품질 문제 없음이면 안내를 숨긴다', () => {
    render(
      <I18nProvider>
        <Overview rows={ROWS} catalog={CATALOG} asOf="2026-06-02" period={7} latestIngest={null} pendingDays={0} />
      </I18nProvider>,
    );
    expect(screen.queryByTestId('ra-pending')).toBeNull();
    expect(screen.queryByTestId('ra-quality')).toBeNull();
  });
});

describe('FilterBar', () => {
  function Host() {
    const [f, setF] = useState<Filters>(DEFAULT_FILTERS);
    return (
      <>
        <FilterBar catalog={CATALOG} value={f} onChange={setF} />
        <output data-testid="f">{`${f.period}|${f.channel}|${f.type}`}</output>
      </>
    );
  }
  it('기간·채널·유형을 바꾼다(유형은 카탈로그에 있는 것만)', () => {
    render(
      <I18nProvider>
        <Host />
      </I18nProvider>,
    );
    expect(screen.getByRole('group', { name: '분석 조건' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('기간'), { target: { value: '90' } });
    fireEvent.change(screen.getByLabelText('유통 채널'), { target: { value: 'mkt-2' } });
    fireEvent.change(screen.getByLabelText('콘텐츠 유형'), { target: { value: 'Music' } });
    expect(screen.getByTestId('f').textContent).toBe('90|mkt-2|Music');
    expect(Array.from((screen.getByLabelText('콘텐츠 유형') as HTMLSelectElement).options).map((o) => o.textContent)).toEqual(['전체', '게임', '음악']);
  });
});
