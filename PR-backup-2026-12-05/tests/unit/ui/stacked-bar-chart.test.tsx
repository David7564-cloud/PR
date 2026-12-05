// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { StackedBarChart, stackColumn } from '@shared/components/StackedBarChart';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const wrap = (ui: ReactNode) => render(<I18nProvider>{ui}</I18nProvider>);
const series = [
  { key: 'a', label: '채널 A', values: [30, 0] },
  { key: 'b', label: '채널 B', values: [10, 0] },
];

describe('stackColumn', () => {
  it('stack 은 값을 그대로, share 는 합 1 로 쌓는다', () => {
    expect(stackColumn(series, 0, 'stack')).toEqual([
      { key: 'a', start: 0, end: 30 },
      { key: 'b', start: 30, end: 40 },
    ]);
    expect(stackColumn(series, 0, 'share')).toEqual([
      { key: 'a', start: 0, end: 0.75 },
      { key: 'b', start: 0.75, end: 1 },
    ]);
  });
  it('합이 0 이거나 음수·빈 값은 높이 0', () => {
    expect(stackColumn(series, 1, 'share').map((s) => s.end - s.start)).toEqual([0, 0]);
    expect(stackColumn([{ key: 'a', label: 'A', values: [-5] }], 0, 'stack')).toEqual([{ key: 'a', start: 0, end: 0 }]);
    expect(stackColumn([{ key: 'a', label: 'A', values: [] }], 0, 'stack')).toEqual([{ key: 'a', start: 0, end: 0 }]);
  });
});

describe('StackedBarChart', () => {
  it('제목·설명이 있는 이미지, 구간 × 계열 조각, 범례, 비중 데이터 표', () => {
    const { container } = wrap(<StackedBarChart title="채널 비중" desc="2개 구간" categories={['06-01', '06-02']} series={series} mode="share" />);
    expect(screen.getByRole('img', { name: /채널 비중/ })).toBeTruthy();
    expect(container.querySelectorAll('rect.chart-seg')).toHaveLength(4);
    expect(container.querySelectorAll('rect.chart-s0')).toHaveLength(2);
    expect(container.querySelectorAll('.chart-legend li')).toHaveLength(2);
    expect(container.querySelector('.chart-legend')?.textContent).toBe('채널 A채널 B');
    const firstRow = container.querySelector('.chart-data tbody tr');
    expect(firstRow?.textContent).toBe('06-0130 (75.0%)10 (25.0%)');
    expect(container.querySelector('figcaption')?.textContent).toBe('채널 비중');
  });
  it('계열이나 구간이 없으면 빈 상태', () => {
    wrap(<StackedBarChart title="없음" desc="없음" categories={[]} series={series} />);
    expect(screen.getByTestId('empty-state').textContent).toContain('없음');
  });
});

describe('StackedBarChart 데이터 표', () => {
  it('같은 구간 라벨이 반복돼도 키 경고 없이 행을 모두 그린다', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = wrap(<StackedBarChart title="반복" desc="d" categories={['w1', 'w1']} series={[{ key: 'a', label: 'A', values: [1, 2] }]} />);
    expect(container.querySelectorAll('.chart-data tbody tr')).toHaveLength(2);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe('StackedBarChart 축·이름', () => {
  it('share 축은 정수 백분율, 설명은 이름이 아니라 aria-describedby 로', () => {
    const { container } = wrap(<StackedBarChart title="채널 비중" desc="2개 구간" categories={['06-01']} series={series} mode="share" />);
    const axis = [...container.querySelectorAll('text.chart-axis')].map((el) => el.textContent);
    expect(axis.slice(0, 3)).toEqual(['0%', '50%', '100%']);
    expect(screen.getByRole('img', { name: '채널 비중' }).getAttribute('aria-describedby')).toBeTruthy();
  });
});
