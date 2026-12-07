// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { KpiStrip } from '../src/KpiStrip';

const text = (id: string) => screen.getByTestId(`ra-kpi-${id}`).textContent ?? '';

describe('KpiStrip', () => {
  it('총액(직전 같은 기간 대비)·일평균·최고 거래일·분석일수·구매자 수·ARPPU', () => {
    render(
      <I18nProvider>
        <KpiStrip kpis={{ total: 260, days: 2, dailyAvg: 130, peak: { date: '2026-06-01', amount: 160 }, buyers: 7, arppu: 260 / 7 }} prevTotal={200} />
      </I18nProvider>,
    );
    expect(screen.getByRole('list', { name: '핵심 지표' })).toBeTruthy();
    expect(text('total')).toContain('260');
    expect(text('total')).toContain('+30.0%');
    expect(text('avg')).toContain('130');
    expect(text('peak')).toContain('160');
    expect(text('peak')).toContain('2026-06-01');
    expect(text('days')).toContain('2일');
    expect(text('buyers')).toContain('7');
    expect(text('arppu')).toContain('37');
  });
  it('값이 없으면 최고 거래일 "없음", ARPPU "-", 직전 0 이면 증감률 없음', () => {
    render(
      <I18nProvider>
        <KpiStrip kpis={{ total: 0, days: 1, dailyAvg: 0, peak: null, buyers: 0, arppu: null }} prevTotal={0} />
      </I18nProvider>,
    );
    expect(text('peak')).toContain('없음');
    expect(text('arppu')).toContain('-');
    expect(text('total')).not.toContain('%');
  });
  it('직전과 같으면(증감 0) 오름·내림 색을 붙이지 않는다', () => {
    render(
      <I18nProvider>
        <KpiStrip kpis={{ total: 200, days: 2, dailyAvg: 100, peak: { date: '2026-06-01', amount: 120 }, buyers: 4, arppu: 50 }} prevTotal={200} />
      </I18nProvider>,
    );
    const cell = screen.getByTestId('ra-kpi-total');
    expect(cell.textContent).toContain('0.0%');
    expect(cell.querySelector('.ra-up')).toBeNull();
    expect(cell.querySelector('.ra-down')).toBeNull();
  });
  it('증가는 ra-up(+ 기호), 감소는 ra-down(- 기호)', () => {
    const kpis = (total: number) => ({ total, days: 2, dailyAvg: total / 2, peak: null, buyers: 4, arppu: total / 4 });
    const { unmount } = render(
      <I18nProvider>
        <KpiStrip kpis={kpis(260)} prevTotal={200} />
      </I18nProvider>,
    );
    let cell = screen.getByTestId('ra-kpi-total');
    expect(cell.querySelector('.ra-up')?.textContent).toBe('+30.0%');
    expect(cell.querySelector('.ra-down')).toBeNull();
    unmount();
    render(
      <I18nProvider>
        <KpiStrip kpis={kpis(150)} prevTotal={200} />
      </I18nProvider>,
    );
    cell = screen.getByTestId('ra-kpi-total');
    expect(cell.querySelector('.ra-down')?.textContent).toBe('-25.0%');
    expect(cell.querySelector('.ra-up')).toBeNull();
  });
});
