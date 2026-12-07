// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ComboChart, comboLayout, type ComboPoint } from '@shared/components/charts/ComboChart';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const DATA: ComboPoint[] = [
  { label: 'a', bar: 30, line: 4 },
  { label: 'b', bar: 45, line: 2 },
];
const fmt = (v: number) => String(v);

describe('comboLayout', () => {
  it('막대와 선은 축을 따로 잡는다', () => {
    const L = comboLayout(DATA, 600, 240);
    expect([L.barMax, L.lineMax]).toEqual([50, 5]);
    expect([L.x(0), L.x(1)]).toEqual([177, 427]);
    expect(L.yBar(30)).toBeCloseTo(91.2, 6);
    expect(L.yLine(4)).toBeCloseTo(51.6, 6);
  });
});

describe('ComboChart', () => {
  function view() {
    return render(
      <I18nProvider>
        <ComboChart
          title="추이"
          desc="두 구간"
          data={DATA}
          barLabel="금액"
          lineLabel="구매자"
          formatBar={fmt}
          formatLine={(v) => `${v}명`}
          fullBar={fmt}
          fullLine={fmt}
          width={600}
          height={240}
          extraTip={(i) => <span data-testid="extra">추가 {i}</span>}
        />
      </I18nProvider>,
    );
  }
  it('막대 2개, 선 1개, 오른쪽 축은 선 형식', () => {
    const { container } = view();
    expect(container.querySelectorAll('rect.chart-sbar')).toHaveLength(2);
    expect(container.querySelector('path.chart-sline')?.getAttribute('d')).toBe('M177.0 51.6 L427.0 130.8');
    expect(Array.from(container.querySelectorAll('text.chart-axis')).map((t) => t.textContent)).toContain('5명');
  });
  it('키보드로 고른 구간의 툴팁에 두 값과 추가 내용을 보이고, 대체 표는 같은 데이터', () => {
    const { container } = view();
    fireEvent.keyDown(screen.getByRole('group', { name: '추이' }), { key: 'ArrowRight' });
    const tip = screen.getByTestId('chart-tip');
    expect(tip.textContent).toContain('금액: 30');
    expect(tip.textContent).toContain('구매자: 4');
    expect(screen.getByTestId('extra').textContent).toBe('추가 0');
    const rows = Array.from(container.querySelectorAll('.chart-data tbody tr')).map((tr) => tr.textContent);
    expect(rows).toEqual(['a304', 'b452']);
  });
  describe('경계 입력', () => {
    const props = { title: '추이', desc: '경계', barLabel: '금액', lineLabel: '구매자', formatBar: fmt, formatLine: fmt, fullBar: fmt, fullLine: fmt };
    it('빈 데이터는 빈 상태', () => {
      render(
        <I18nProvider>
          <ComboChart {...props} data={[]} />
        </I18nProvider>,
      );
      expect(screen.getByTestId('empty-state')).toBeTruthy();
    });
    it('값이 모두 0 이거나 한 점이어도 좌표에 NaN 이 없다', () => {
      const { container } = render(
        <I18nProvider>
          <ComboChart {...props} data={[{ label: 'a', bar: 0, line: 0 }]} />
        </I18nProvider>,
      );
      expect(container.innerHTML).not.toContain('NaN');
      expect(container.querySelectorAll('rect.chart-sbar')).toHaveLength(1);
    });
    it('NaN 이 섞여도 rect, circle, path 속성에 NaN 이 없다', () => {
      const { container } = render(
        <I18nProvider>
          <ComboChart {...props} data={[{ label: 'a', bar: Number.NaN, line: 3 }, { label: 'b', bar: 5, line: Number.NaN }, { label: 'c', bar: 2, line: 1 }]} />
        </I18nProvider>,
      );
      fireEvent.keyDown(screen.getByRole('group', { name: '추이' }), { key: 'ArrowRight' });
      fireEvent.keyDown(screen.getByRole('group', { name: '추이' }), { key: 'ArrowRight' });
      const attrs = Array.from(container.querySelectorAll('rect, circle, path')).flatMap((e) => Array.from(e.attributes).map((a) => a.value));
      expect(attrs.some((v) => v.includes('NaN'))).toBe(false);
    });
  });
});
