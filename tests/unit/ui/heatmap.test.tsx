// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Heatmap, heatLayout } from '@shared/components/charts/Heatmap';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const ROWS = [{ key: 'r1', label: 'R1' }, { key: 'r2', label: 'R2' }];
const COLS = [{ key: 'c1', label: 'C1' }, { key: 'c2', label: 'C2' }, { key: 'c3', label: 'C3' }];

describe('Heatmap', () => {
  it('heatLayout: 라벨 자리 + 칸 크기', () => {
    const L = heatLayout(5, 6);
    expect([L.width, L.height, L.cellX(2), L.cellY(1)]).toEqual([480, 188, 224, 60]);
  });
  it('칸 단계 클래스, 위아래 키는 한 줄씩, 단계 범례', () => {
    const { container } = render(
      <I18nProvider>
        <Heatmap title="교차" desc="2×3" rows={ROWS} cols={COLS} values={[[0, 5, 10], [1, 2, 3]]} format={String} full={String} corner="행" />
      </I18nProvider>,
    );
    const classes = Array.from(container.querySelectorAll('.chart-plot rect')).map((r) => r.getAttribute('class'));
    expect(classes).toEqual(['chart-heat-0', 'chart-heat-3', 'chart-heat-5', 'chart-heat-1', 'chart-heat-2', 'chart-heat-2']);
    const group = screen.getByRole('group', { name: '교차' });
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('R1 × C10');
    fireEvent.keyDown(group, { key: 'ArrowDown' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('R2 × C11');
    expect(container.querySelector('.chart-heat-scale')?.textContent).toBe('낮음높음');
    expect(container.querySelectorAll('.chart-heat-scale rect')).toHaveLength(6);
  });

  describe('경계 입력', () => {
    const base = { title: '교차', desc: '경계', format: String, full: String, corner: '행' };
    it('행이나 열이 없으면 빈 상태', () => {
      render(
        <I18nProvider>
          <Heatmap {...base} rows={[]} cols={COLS} values={[]} />
        </I18nProvider>,
      );
      expect(screen.getByTestId('empty-state')).toBeTruthy();
    });
    it('값이 모두 0 이거나 모자라거나 NaN 이어도 NaN 좌표 없이 0단계로 그린다', () => {
      const { container } = render(
        <I18nProvider>
          <Heatmap {...base} rows={ROWS} cols={COLS} values={[[0, 0, 0], [Number.NaN]]} />
        </I18nProvider>,
      );
      fireEvent.keyDown(screen.getByRole('group', { name: '교차' }), { key: 'End' });
      const classes = Array.from(container.querySelectorAll('.chart-plot rect')).map((r) => r.getAttribute('class'));
      expect(classes.every((c) => c?.startsWith('chart-heat-0'))).toBe(true);
      expect(container.querySelector('svg')?.innerHTML).not.toContain('NaN');
    });
  });
});
