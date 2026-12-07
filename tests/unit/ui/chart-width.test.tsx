// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AreaShareChart } from '@shared/components/charts/AreaShareChart';
import { ComboChart } from '@shared/components/charts/ComboChart';
import { DonutChart } from '@shared/components/charts/DonutChart';
import { HBarChart } from '@shared/components/charts/HBarChart';
import { Heatmap } from '@shared/components/charts/Heatmap';
import { MultiLineChart } from '@shared/components/charts/MultiLineChart';
import { plotBox, xTickIndexes } from '@shared/components/charts/geometry';
import { heatLayout } from '@shared/components/charts/Heatmap';
import { useChartWidth } from '@shared/components/charts/useChartWidth';
import { I18nProvider } from '@shared/i18n/I18nProvider';

/**
 * jsdom 에는 ResizeObserver 가 없다. 테스트 안에서만 흉내 낸다: observe 하면 지금 정한 폭(width)을 바로 한 번 알리고,
 * resize(w) 로 폭을 바꾸면 지켜보는 모든 요소에 다시 알린다.
 */
let width = 0;
/** false 면 observe 해도 바로 알리지 않는다(실제 브라우저처럼 첫 알림이 그린 뒤에 온다). */
let notifyOnObserve = true;
const watched = new Set<{ cb: ResizeObserverCallback; el: Element; ro: ResizeObserver }>();
class FakeResizeObserver {
  constructor(private cb: ResizeObserverCallback) {}
  observe(el: Element) {
    const entry = { cb: this.cb, el, ro: this as unknown as ResizeObserver };
    watched.add(entry);
    if (notifyOnObserve) this.cb([{ target: el, contentRect: { width } } as unknown as ResizeObserverEntry], entry.ro);
  }
  unobserve() {}
  disconnect() {
    for (const w of Array.from(watched)) if (w.ro === (this as unknown as ResizeObserver)) watched.delete(w);
  }
}
function resize(w: number) {
  width = w;
  act(() => {
    for (const { cb, el, ro } of Array.from(watched)) cb([{ target: el, contentRect: { width: w } } as unknown as ResizeObserverEntry], ro);
  });
}

const fmt = (v: number) => String(v);
const cats = Array.from({ length: 31 }, (_, i) => `${i + 1}일`);
const CHARTS: [string, ReactElement][] = [
  ['ComboChart', <ComboChart key="c" title="추이" desc="d" data={cats.map((label, i) => ({ label, bar: i * 10, line: i }))} barLabel="금액" lineLabel="구매자" formatBar={fmt} formatLine={fmt} fullBar={fmt} fullLine={fmt} />],
  ['MultiLineChart', <MultiLineChart key="m" title="추이" desc="d" categories={cats} series={[{ key: 'a', label: 'A', values: cats.map((_, i) => i) }]} format={fmt} full={fmt} />],
  ['AreaShareChart', <AreaShareChart key="a" title="추이" desc="d" categories={cats} series={[{ key: 'a', label: 'A', values: cats.map(() => 1) }, { key: 'b', label: 'B', values: cats.map(() => 3) }]} full={fmt} />],
  ['HBarChart', <HBarChart key="h" title="추이" desc="d" items={[{ key: 'a', label: 'A', value: 40 }, { key: 'b', label: 'B', value: 10 }]} format={fmt} full={fmt} valueHeader="금액" />],
  ['Heatmap', <Heatmap key="hm" title="추이" desc="d" rows={[{ key: 'r', label: 'R' }]} cols={[{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'c', label: 'C' }]} values={[[1, 2, 3]]} format={fmt} full={fmt} corner="행" />],
];

const viewBoxWidth = (c: HTMLElement) => Number(c.querySelector('.chart-plot svg')?.getAttribute('viewBox')?.split(' ')[2]);
/** svg 안 rect·text·circle 의 x 좌표(오른쪽 끝 포함)가 모두 [0, w] 안인지 */
function xsWithin(c: HTMLElement, w: number): boolean {
  const xs = Array.from(c.querySelectorAll('.chart-plot svg rect, .chart-plot svg text, .chart-plot svg circle')).flatMap((e) => {
    const x = Number(e.getAttribute('x') ?? e.getAttribute('cx'));
    const rw = Number(e.getAttribute('width') ?? 0);
    return [x, x + rw];
  });
  return xs.length > 0 && xs.every((x) => Number.isFinite(x) && x >= 0 && x <= w);
}

describe('차트를 칸 폭에 맞춰 다시 그린다', () => {
  beforeEach(() => {
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
  });
  afterEach(() => {
    delete (window as unknown as { ResizeObserver?: unknown }).ResizeObserver;
    watched.clear();
    width = 0;
    notifyOnObserve = true;
  });

  it.each(CHARTS)('%s: 잰 폭 1000·340 을 viewBox 폭으로 쓰고 그림 좌표가 그 폭 안이다', (_name, el) => {
    width = 1000;
    const { container } = render(<I18nProvider>{el}</I18nProvider>);
    expect(viewBoxWidth(container)).toBe(1000);
    expect(xsWithin(container, 1000)).toBe(true);
    resize(340.4);
    expect(viewBoxWidth(container)).toBe(340);
    // 열지도는 칸이 최소 폭보다 좁아지면 그림을 칸 폭보다 넓게 두고 가로로 스크롤한다(아래 별도 검사).
    if (_name !== 'Heatmap') expect(xsWithin(container, 340)).toBe(true);
  });

  it('열지도: 칸이 최소 폭 아래로 줄면 svg 를 그 폭 아래로 줄이지 않는다(가로 스크롤)', () => {
    width = 200;
    const cols = Array.from({ length: 8 }, (_, i) => ({ key: `c${i}`, label: `C${i}` }));
    const { container } = render(
      <I18nProvider>
        <Heatmap title="교차" desc="d" rows={[{ key: 'r', label: 'R' }]} cols={cols} values={[cols.map((_, i) => i)]} format={fmt} full={fmt} corner="행" />
      </I18nProvider>,
    );
    const w = viewBoxWidth(container);
    expect(w).toBeGreaterThan(200);
    expect((container.querySelector('.chart-plot svg') as SVGElement).style.minWidth).toBe(`${w}px`);
    expect(xsWithin(container, w)).toBe(true);
    // 툴팁 left(%)는 .chart-plot 폭 기준이므로, 그림이 칸보다 넓을 때 .chart-plot 도 그림 폭 아래로 줄지 않아야 칸 위에 뜬다.
    expect((container.querySelector('.chart-plot') as HTMLElement).style.minWidth).toBe(`${w}px`);
  });

  it('잰 폭이 소수(583.5)이면 내림한 정수를 쓴다(올림하면 가로 스크롤 상자가 0.5px 넘친다)', () => {
    width = 583.5;
    function Probe() {
      const [ref, w] = useChartWidth<HTMLDivElement>(10);
      return <div ref={ref} data-testid="probe" data-w={w} />;
    }
    render(<Probe />);
    expect(screen.getByTestId('probe').dataset.w).toBe('583');
  });

  it('그리기 전에 칸의 clientWidth 로 한 번 잰다(ResizeObserver 첫 알림을 기다리지 않는다)', () => {
    notifyOnObserve = false;
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 500 });
    try {
      const { container } = render(<I18nProvider>{CHARTS[0][1]}</I18nProvider>);
      expect(viewBoxWidth(container)).toBe(500);
    } finally {
      if (desc) Object.defineProperty(HTMLElement.prototype, 'clientWidth', desc);
      else delete (HTMLElement.prototype as unknown as { clientWidth?: number }).clientWidth;
    }
  });

  it('언마운트하면 ResizeObserver 를 끊는다', () => {
    width = 700;
    const { unmount } = render(<I18nProvider>{CHARTS[0][1]}</I18nProvider>);
    expect(watched.size).toBeGreaterThan(0);
    unmount();
    expect(watched.size).toBe(0);
  });

  it('빈 상태로 그렸다가 데이터가 나중에 들어오면 그때 잰 폭으로 그린다', () => {
    width = 800;
    const combo = (data: { label: string; bar: number; line: number }[]) => (
      <I18nProvider>
        <ComboChart title="추이" desc="d" data={data} barLabel="금액" lineLabel="구매자" formatBar={fmt} formatLine={fmt} fullBar={fmt} fullLine={fmt} />
      </I18nProvider>
    );
    const { container, rerender } = render(combo([]));
    expect(container.querySelector('.chart-plot svg')).toBeNull();
    rerender(combo(cats.map((label, i) => ({ label, bar: i, line: i }))));
    expect(viewBoxWidth(container)).toBe(800);
  });

  it('ComboChart: 좁은 폭에서는 x축 라벨을 xTickIndexes 로 솎아 그린다', () => {
    width = 340;
    const { container } = render(<I18nProvider>{CHARTS[0][1]}</I18nProvider>);
    const picked = xTickIndexes(cats, plotBox(340, 260).width, 'band');
    expect(picked.length).toBeLessThan(cats.length);
    const xLabels = Array.from(container.querySelectorAll('.chart-plot svg text.chart-axis[text-anchor="middle"]')).map((e) => e.textContent);
    expect(xLabels).toEqual(picked.map((i) => cats[i]));
  });

  it('도넛: 잰 폭을 한 변으로 쓴다', () => {
    width = 280;
    const { container } = render(
      <I18nProvider>
        <DonutChart title="구성" desc="d" data={[{ key: 'a', label: 'A', value: 3 }, { key: 'b', label: 'B', value: 1 }]} full={fmt} />
      </I18nProvider>,
    );
    expect(container.querySelector('.chart-plot svg')?.getAttribute('viewBox')).toBe('0 0 280 280');
  });

  it('잰 폭이 0 이면(첫 렌더·숨은 칸) 기존 기본 폭을 쓴다', () => {
    width = 0;
    const { container } = render(<I18nProvider>{CHARTS[0][1]}</I18nProvider>);
    expect(viewBoxWidth(container)).toBe(640);
  });
});

describe('ResizeObserver 가 없으면 기존 기본 폭', () => {
  it.each([
    ['ComboChart', 640],
    ['MultiLineChart', 640],
    ['AreaShareChart', 640],
    ['HBarChart', 600],
    ['Heatmap', 96 + 3 * 64],
  ] as const)('%s → %i', (name, w) => {
    const el = CHARTS.find(([n]) => n === name)![1];
    const { container } = render(<I18nProvider>{el}</I18nProvider>);
    expect(viewBoxWidth(container)).toBe(w);
  });
});

describe('xTickIndexes: 좁은 폭에서 x축 라벨이 겹치지 않게 솎는다', () => {
  const labels = Array.from({ length: 31 }, (_, i) => `${i + 1}일`);
  it('넓으면 최대 8개', () => {
    expect(xTickIndexes(labels, 1100, 'point')).toHaveLength(8);
  });
  it('좁으면 라벨 사이 간격이 라벨 폭보다 넓을 만큼만 남긴다', () => {
    const picked = xTickIndexes(labels, 230, 'point');
    expect(picked.length).toBeGreaterThanOrEqual(2);
    expect(picked.length).toBeLessThan(8);
    expect(picked[0]).toBe(0);
    expect(picked[picked.length - 1]).toBe(30);
    const unit = 230 / 30;
    const gaps = picked.slice(1).map((v, i) => (v - picked[i]) * unit);
    // 가장 긴 라벨 '31일' 은 약 24px. 끝 라벨은 오른쪽 정렬이라 라벨 폭의 1.5배에 빈칸 12px 를 더해 띄운다.
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(24 * 1.5 + 12);
  });
  it('항목이 하나 이하이거나 폭이 0 이어도 끝 라벨은 남긴다', () => {
    expect(xTickIndexes(['a'], 100, 'band')).toEqual([0]);
    expect(xTickIndexes([], 100, 'band')).toEqual([]);
    expect(xTickIndexes(labels, 0, 'point')).toEqual([0, 30]);
  });
});

describe('열지도 포인터·툴팁 좌표는 잰 폭으로 나눈 칸 폭을 쓴다', () => {
  // jsdom 에는 PointerEvent 가 없어 좌표가 빠지므로, 테스트 안에서만 MouseEvent 로 대신한다.
  let added = false;
  beforeAll(() => {
    if ('PointerEvent' in window) return;
    added = true;
    class TestPointerEvent extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? 'mouse';
      }
    }
    (window as unknown as { PointerEvent: unknown }).PointerEvent = TestPointerEvent;
  });
  afterAll(() => {
    if (added) delete (window as unknown as { PointerEvent?: unknown }).PointerEvent;
  });
  beforeEach(() => {
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
  });
  afterEach(() => {
    delete (window as unknown as { ResizeObserver?: unknown }).ResizeObserver;
    watched.clear();
    width = 0;
  });

  it('폭 1000·3열(칸 약 301px): 포인터가 놓인 칸을 고르고 툴팁 left 는 그 칸 가운데', () => {
    width = 1000;
    render(<I18nProvider>{CHARTS[4][1]}</I18nProvider>);
    const L = heatLayout(1, 3, 1000);
    expect(L.cellW).toBeGreaterThan(300);
    const svg = screen.getByRole('img', { name: '추이' });
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: L.width, bottom: L.height, width: L.width, height: L.height, x: 0, y: 0, toJSON: () => ({}) });
    const cy = L.cellY(0) + 16;
    for (const [c, label] of [[1, 'B'], [2, 'C']] as const) {
      fireEvent.pointerMove(svg, { clientX: L.cellX(c) + L.cellW / 2, clientY: cy, pointerType: 'mouse' });
      const tip = screen.getByTestId('chart-tip');
      expect(tip.textContent).toContain(`R × ${label}`);
      expect(parseFloat(tip.style.left)).toBeCloseTo(((L.cellX(c) + L.cellW / 2) / L.width) * 100, 3);
    }
  });
});
