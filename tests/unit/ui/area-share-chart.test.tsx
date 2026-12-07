// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AreaShareChart, shareBands, type ShareInput } from '@shared/components/charts/AreaShareChart';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const SERIES: ShareInput[] = [
  { key: 'a', label: 'A', values: [1, 3] },
  { key: 'b', label: 'B', values: [1, 1] },
];

describe('AreaShareChart', () => {
  it('shareBands 는 시점별 비중을 아래에서부터 쌓는다', () => {
    expect(shareBands(2, SERIES)).toEqual([
      { key: 'a', label: 'A', shares: [0.5, 0.75], bottom: [0, 0], top: [0.5, 0.75] },
      { key: 'b', label: 'B', shares: [0.5, 0.25], bottom: [0.5, 0.75], top: [1, 1] },
    ]);
  });
  it('합계가 0 인 시점은 모두 0', () => {
    const [a] = shareBands(1, [{ key: 'a', label: 'A', values: [0] }]);
    expect([a.shares, a.top]).toEqual([[0], [0]]);
  });
  it('면 2개, y 축은 백분율, 툴팁은 그 시점의 비중', () => {
    const { container } = render(
      <I18nProvider>
        <AreaShareChart title="비중" desc="두 계열" categories={['06-01', '06-02']} series={SERIES} full={String} />
      </I18nProvider>,
    );
    expect(container.querySelectorAll('path.chart-sarea')).toHaveLength(2);
    const axis = Array.from(container.querySelectorAll('text.chart-axis')).map((t) => t.textContent);
    expect(axis).toEqual(expect.arrayContaining(['0%', '50%', '100%']));
    fireEvent.keyDown(screen.getByRole('group', { name: '비중' }), { key: 'End' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('06-02A: 75.0%B: 25.0%');
    const cells = Array.from(container.querySelectorAll('.chart-data tbody tr')).map((tr) => tr.textContent);
    expect(cells[1]).toBe('06-0275.0% (3)25.0% (1)');
  });

  describe('경계 입력', () => {
    const base = { title: '비중', desc: '경계', full: String };
    it('빈 데이터는 빈 상태', () => {
      render(
        <I18nProvider>
          <AreaShareChart {...base} categories={[]} series={[]} />
        </I18nProvider>,
      );
      expect(screen.getByTestId('empty-state')).toBeTruthy();
    });
    it('NaN 값은 0 으로 보고 비중에 NaN 이 없다', () => {
      expect(shareBands(2, [{ key: 'a', label: 'A', values: [Number.NaN, 2] }, { key: 'b', label: 'B', values: [1, 2] }]).map((b) => b.shares)).toEqual([
        [0, 0.5],
        [1, 0.5],
      ]);
    });
    it('시점이 하나이거나 합계가 0 이어도 경로와 툴팁에 NaN 이 없다', () => {
      const { container } = render(
        <I18nProvider>
          <AreaShareChart {...base} categories={['06-01']} series={[{ key: 'a', label: 'A', values: [0] }, { key: 'b', label: 'B', values: [0] }]} />
        </I18nProvider>,
      );
      fireEvent.keyDown(screen.getByRole('group', { name: '비중' }), { key: 'ArrowRight' });
      expect(container.innerHTML).not.toContain('NaN');
      expect(container.querySelectorAll('path.chart-sarea')).toHaveLength(2);
    });
  });
});
