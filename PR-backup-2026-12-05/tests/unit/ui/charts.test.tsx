// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { BarChart, LineChart, niceMax, scaleLinear, tickIndexes } from '@shared/components/charts';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const wrap = (ui: ReactNode) => render(<I18nProvider>{ui}</I18nProvider>);
const data = [
  { label: '1월', value: 10 },
  { label: '2월', value: 30 },
  { label: '3월', value: 20 },
];

describe('차트 계산', () => {
  it('niceMax·scaleLinear·tickIndexes', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(12)).toBe(20);
    expect(niceMax(450)).toBe(500);
    expect(niceMax(1000)).toBe(1000);
    const s = scaleLinear([0, 10], [100, 0]);
    expect(s(0)).toBe(100);
    expect(s(5)).toBe(50);
    expect(scaleLinear([3, 3], [1, 2])(3)).toBe(1);
    expect(tickIndexes(5)).toEqual([0, 1, 2, 3, 4]);
    expect(tickIndexes(20, 8)).toEqual([0, 3, 6, 9, 12, 15, 19]);
  });
  it('tickIndexes 는 마지막 인덱스를 항상 포함하고 max 개를 넘지 않는다', () => {
    for (let n = 1; n <= 200; n++) {
      for (const max of [2, 3, 5, 8, 12]) {
        const t = tickIndexes(n, max);
        expect(t[0], `${n}/${max}`).toBe(0);
        expect(t[t.length - 1], `${n}/${max}`).toBe(n - 1);
        expect(t.length, `${n}/${max}`).toBeLessThanOrEqual(Math.max(max, 1));
        expect(new Set(t).size).toBe(t.length);
      }
    }
  });
});

describe('LineChart / BarChart', () => {
  it('선 차트: 제목·설명이 있는 이미지, 점, 데이터 표', () => {
    const { container } = wrap(<LineChart title="월별 값" data={data} />);
    expect(screen.getByRole('img', { name: /월별 값/ })).toBeTruthy();
    expect(container.querySelector('path.chart-line')?.getAttribute('d')).toMatch(/^M/);
    expect(container.querySelectorAll('circle.chart-dot')).toHaveLength(3);
    expect(container.querySelectorAll('.chart-data tbody tr')).toHaveLength(3);
    expect(container.querySelector('figcaption')?.textContent).toBe('월별 값');
    const svg = screen.getByRole('img');
    const descId = svg.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId!)?.textContent).toBe('3개 항목의 값');
    expect(svg.getAttribute('aria-labelledby')).not.toContain(descId!);
  });
  it('유한하지 않은 값은 빼고, 음수는 0 으로 그린다', () => {
    const { container } = wrap(
      <LineChart
        title="값"
        data={[
          { label: 'a', value: 1 },
          { label: 'b', value: Number.NaN },
          { label: 'c', value: Number.POSITIVE_INFINITY },
          { label: 'd', value: -4 },
        ]}
      />,
    );
    expect(container.querySelectorAll('circle.chart-dot')).toHaveLength(2);
    expect(container.querySelector('path.chart-line')?.getAttribute('d')).not.toMatch(/NaN|Infinity/);
    expect(container.querySelectorAll('.chart-data tbody tr')).toHaveLength(2);
  });
  it('모든 값이 유한하지 않으면 빈 상태', () => {
    wrap(<BarChart title="비어 있음" data={[{ label: 'a', value: Number.NaN }]} />);
    expect(screen.getByTestId('empty-state')).toBeTruthy();
  });
  it('최댓값이 1 미만이면 축 눈금을 소수 둘째 자리까지 쓴다', () => {
    const { container } = wrap(<BarChart title="작은 값" data={[{ label: 'a', value: 0.03 }]} />);
    const labels = Array.from(container.querySelectorAll('text.chart-axis')).map((n) => n.textContent);
    expect(labels).toContain('0.03');
    expect(labels).toContain('0.05');
  });
  it('format 은 축 눈금에만 쓰고, 데이터 표는 기본으로 전체 숫자를 보인다(tableFormat 으로 바꿀 수 있다)', () => {
    const big = [
      { label: 'a', value: 1234567 },
      { label: 'b', value: 2500000 },
    ];
    const compact = (v: number) => `${(v / 1e6).toFixed(1)}M`;
    const cells = (c: HTMLElement) => Array.from(c.querySelectorAll('.chart-data tbody td')).map((n) => n.textContent);
    const { container, unmount } = wrap(<LineChart title="큰 값" data={big} format={compact} />);
    expect(Array.from(container.querySelectorAll('text.chart-axis')).map((n) => n.textContent)).toContain('5.0M');
    expect(cells(container)).toEqual(['1,234,567', '2,500,000']);
    unmount();
    const bar = wrap(<BarChart title="큰 값" data={big} format={compact} tableFormat={(v) => `${v}원`} />);
    expect(cells(bar.container)).toEqual(['1234567원', '2500000원']);
  });
  it('막대 차트: 막대 수와 0 값의 높이', () => {
    const { container } = wrap(<BarChart title="막대" data={[{ label: 'a', value: 2 }, { label: 'b', value: 0 }]} />);
    const bars = container.querySelectorAll('rect.chart-bar');
    expect(bars).toHaveLength(2);
    expect(Number(bars[0].getAttribute('height'))).toBeGreaterThan(0);
    expect(Number(bars[1].getAttribute('height'))).toBe(0);
  });
  it('빈 데이터는 빈 상태', () => {
    wrap(<LineChart title="없음" data={[]} />);
    expect(screen.getByTestId('empty-state').textContent).toContain('없음');
  });
});

describe('LineChart x 축 끝 라벨', () => {
  it('마지막 라벨은 오른쪽 끝에 맞춰(end) 잘리지 않게 한다', () => {
    const { container } = render(
      <I18nProvider>
        <LineChart title="추이" data={[{ label: '06-01', value: 1 }, { label: '06-02', value: 2 }, { label: '06-03', value: 3 }]} />
      </I18nProvider>,
    );
    const labels = [...container.querySelectorAll('text.chart-axis')].filter((el) => /^06-/.test(el.textContent ?? ''));
    expect(labels.map((el) => el.getAttribute('text-anchor'))).toEqual(['middle', 'middle', 'end']);
  });
});

describe('tickIndexes 끝 간격', () => {
  it('마지막 눈금과 직전 눈금 사이가 보통 간격보다 좁으면 직전 눈금을 마지막으로 바꾼다(끝 라벨 겹침 방지)', () => {
    expect(tickIndexes(28, 8)).toEqual([0, 4, 8, 12, 16, 20, 27]);
    for (let n = 9; n <= 120; n++) {
      const t = tickIndexes(n, 8);
      const step = Math.ceil(n / 8);
      expect(t[t.length - 1] - t[t.length - 2], `${n}`).toBeGreaterThanOrEqual(step);
    }
  });
});
