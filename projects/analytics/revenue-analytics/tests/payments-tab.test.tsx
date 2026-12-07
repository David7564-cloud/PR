// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { PaymentsTab } from '../src/PaymentsTab';
import { buildAnalysis, defaultView } from '../src/useFilters';
import { CATALOG, row } from './helpers';

const ROWS = [
  row('2026-06-01', 'ttl-001', 'ch-dom', 100, 2, 'pm-card', 1, 20),
  row('2026-06-01', 'ttl-002', 'ch-intl', 50, 1, 'pm-wallet'),
  row('2026-06-03', 'ttl-001', 'ch-dom', 30),
];

describe('PaymentsTab', () => {
  it('합계, 요약 표(금액순), 최근 3일 표', () => {
    const view = { ...defaultView(), range: 'custom' as const, from: '2026-06-01', to: '2026-06-03' };
    render(
      <I18nProvider>
        <PaymentsTab analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-30')} catalog={CATALOG} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('ra-payment-total').textContent).toBe('합계 180');
    const summary = screen.getByRole('table', { name: '결제수단 요약 (2026-06-01 ~ 2026-06-03)' });
    const rows = within(summary).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.querySelector('td')?.textContent)).toEqual(['카드', '간편결제']);
    const recent = screen.getByRole('table', { name: '최근 3일 결제수단별 금액 (기준 2026-06-03)' });
    expect(within(recent).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['결제수단', '06-01', '06-02', '06-03']);
  });
  it('합계 문장은 차트·요약 표 아래에 한 줄로 둔다', () => {
    const view = { ...defaultView(), range: 'custom' as const, from: '2026-06-01', to: '2026-06-03' };
    render(
      <I18nProvider>
        <PaymentsTab analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-30')} catalog={CATALOG} />
      </I18nProvider>,
    );
    const table = screen.getByRole('table', { name: '결제수단 요약 (2026-06-01 ~ 2026-06-03)' });
    const total = screen.getByTestId('ra-payment-total');
    expect(table.compareDocumentPosition(total) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(table.compareDocumentPosition(total) & Node.DOCUMENT_POSITION_CONTAINED_BY).toBeFalsy();
  });
});

describe('PaymentsTab 값', () => {
  const view = { ...defaultView(), range: 'custom' as const, from: '2026-06-01', to: '2026-06-03' };
  const cellsOf = (name: string) =>
    within(screen.getByRole('table', { name })).getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent));
  function renderPay() {
    render(
      <I18nProvider>
        <PaymentsTab analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-30')} catalog={CATALOG} />
      </I18nProvider>,
    );
  }
  it('요약 표: 금액·비중·취소 금액·건수·구매자 수·건당 금액(금액 ÷ 건수)', () => {
    renderPay();
    // 카드 = 100(2건·구매자 1·취소 20) + 30(1건), 간편결제 = 50(1건)
    expect(cellsOf('결제수단 요약 (2026-06-01 ~ 2026-06-03)')).toEqual([
      ['카드', '130', '72.2%', '20', '3', '2', '43'],
      ['간편결제', '50', '27.8%', '0', '1', '1', '50'],
    ]);
  });
  it('최근 3일 표는 기준일(기간 끝) 당일까지 포함', () => {
    renderPay();
    expect(cellsOf('최근 3일 결제수단별 금액 (기준 2026-06-03)')).toEqual([
      ['카드', '100', '0', '30'],
      ['간편결제', '50', '0', '0'],
    ]);
  });
});
