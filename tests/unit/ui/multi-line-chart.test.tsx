// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MultiLineChart, visibleMax, type LineSeries } from '@shared/components/charts/MultiLineChart';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const SERIES: LineSeries[] = [
  { key: 'a', label: 'A', values: [1, null, 3] },
  { key: 'b', label: 'B', values: [20, 20, 20] },
];
const view = () =>
  render(
    <I18nProvider>
      <MultiLineChart title="비교" desc="두 선" categories={['1', '2', '3']} series={SERIES} format={String} full={String} />
    </I18nProvider>,
  );

describe('MultiLineChart', () => {
  it('visibleMax 는 보이는 계열만 본다', () => {
    expect(visibleMax(SERIES, new Set())).toBe(20);
    expect(visibleMax(SERIES, new Set(['b']))).toBe(5);
  });
  it('빈 값에서 선을 끊고, 표에는 - 로 보인다', () => {
    const { container } = view();
    const paths = container.querySelectorAll('path.chart-sline');
    expect(paths).toHaveLength(2);
    expect(paths[0].getAttribute('d')?.match(/M/g)).toHaveLength(2);
    const firstCol = Array.from(container.querySelectorAll('.chart-data tbody tr')).map((tr) => tr.querySelectorAll('td')[0].textContent);
    expect(firstCol).toEqual(['1', '-', '3']);
  });
  it('범례로 계열을 끄고 켜며, 마지막 하나는 끌 수 없다', () => {
    const { container } = view();
    fireEvent.click(screen.getByRole('button', { name: 'B' }));
    expect(container.querySelectorAll('path.chart-sline')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'B' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: 'A' }).getAttribute('aria-disabled')).toBe('true');
  });
  it('키보드로 고른 지점의 툴팁은 보이는 계열 값을 모두 보인다', () => {
    view();
    const group = screen.getByRole('group', { name: '비교' });
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('2A: -B: 20');
  });

  describe('경계 입력', () => {
    const base = { title: '비교', desc: '경계', format: String, full: String };
    it('빈 데이터는 빈 상태', () => {
      render(
        <I18nProvider>
          <MultiLineChart {...base} categories={[]} series={[]} />
        </I18nProvider>,
      );
      expect(screen.getByTestId('empty-state')).toBeTruthy();
    });
    it('값이 모두 0 이거나 NaN 이어도 좌표에 NaN 이 없다', () => {
      const { container } = render(
        <I18nProvider>
          <MultiLineChart {...base} categories={['1', '2']} series={[{ key: 'a', label: 'A', values: [0, 0] }, { key: 'b', label: 'B', values: [Number.NaN, 0] }]} />
        </I18nProvider>,
      );
      const group = screen.getByRole('group', { name: '비교' });
      fireEvent.keyDown(group, { key: 'ArrowRight' });
      expect(container.innerHTML).not.toContain('NaN');
    });
  });
});
