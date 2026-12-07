// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DonutChart, donutLayout, RING, type DonutDatum } from '@shared/components/charts/DonutChart';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const DATA: DonutDatum[] = [
  { key: 'a', label: 'A', value: 3 },
  { key: 'b', label: 'B', value: 0 },
  { key: 'c', label: 'C', value: 1 },
];

describe('DonutChart', () => {
  it('donutLayout 은 0 인 항목을 빼고 비중을 계산한다', () => {
    const L = donutLayout(DATA, 200);
    expect(L.slices.map((s) => [s.key, s.share])).toEqual([
      ['a', 0.75],
      ['c', 0.25],
    ]);
    expect([L.cx, L.r, L.r0, L.total]).toEqual([100, 96, 96 * RING, 4]);
    expect(L.slices[0].start).toBe(0);
  });
  it('조각 2개, 가운데 합계, 범례에 비중, 키보드 툴팁', () => {
    const { container } = render(
      <I18nProvider>
        <DonutChart title="구성" desc="두 항목" data={DATA} full={String} />
      </I18nProvider>,
    );
    expect(container.querySelectorAll('path.chart-sarc')).toHaveLength(2);
    expect(screen.getByTestId('donut-total').textContent).toBe('4');
    expect(container.querySelector('.chart-legend')?.textContent).toBe('A 75.0%C 25.0%');
    fireEvent.keyDown(screen.getByRole('group', { name: '구성' }), { key: 'ArrowRight' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('A3비중 75.0%');
  });
  it('합계가 0 이면 빈 상태', () => {
    render(
      <I18nProvider>
        <DonutChart title="구성" desc="없음" data={[{ key: 'a', label: 'A', value: 0 }]} full={String} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('empty-state')).toBeTruthy();
  });

  describe('경계 입력', () => {
    it('빈 배열과 NaN·음수뿐인 입력은 빈 상태', () => {
      const { rerender } = render(
        <I18nProvider>
          <DonutChart title="구성" desc="없음" data={[]} full={String} />
        </I18nProvider>,
      );
      expect(screen.getByTestId('empty-state')).toBeTruthy();
      rerender(
        <I18nProvider>
          <DonutChart title="구성" desc="없음" data={[{ key: 'a', label: 'A', value: Number.NaN }, { key: 'b', label: 'B', value: -3 }]} full={String} />
        </I18nProvider>,
      );
      expect(screen.getByTestId('empty-state')).toBeTruthy();
    });
    it('한 항목이 100% 여도 호 경로에 NaN 이 없고 툴팁이 열린다', () => {
      const { container } = render(
        <I18nProvider>
          <DonutChart title="구성" desc="하나" data={[{ key: 'a', label: 'A', value: 5 }]} full={String} />
        </I18nProvider>,
      );
      fireEvent.keyDown(screen.getByRole('group', { name: '구성' }), { key: 'ArrowRight' });
      expect(container.innerHTML).not.toContain('NaN');
      expect(screen.getByTestId('chart-tip').textContent).toBe('A5비중 100.0%');
    });
  });
});
