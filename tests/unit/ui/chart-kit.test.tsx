// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ChartDataTable } from '@shared/components/charts/ChartDataTable';
import { ChartSurface, containTipTop, moveCursor } from '@shared/components/charts/ChartSurface';
import { Legend, seriesClass, toggleSeries } from '@shared/components/charts/Legend';
import { I18nProvider } from '@shared/i18n/I18nProvider';

describe('moveCursor', () => {
  it('좌우·Home·End, 위아래는 rowSize 만큼, Esc 는 닫기, 그 밖은 처리하지 않음', () => {
    expect(moveCursor(null, 'ArrowRight', 5)).toBe(0);
    expect(moveCursor(4, 'ArrowRight', 5)).toBe(4);
    expect(moveCursor(2, 'ArrowLeft', 5)).toBe(1);
    expect(moveCursor(null, 'End', 5)).toBe(4);
    expect(moveCursor(3, 'Home', 5)).toBe(0);
    expect(moveCursor(1, 'ArrowDown', 6, 3)).toBe(4);
    expect(moveCursor(4, 'ArrowDown', 6, 3)).toBe(4);
    expect(moveCursor(4, 'ArrowUp', 6, 3)).toBe(1);
    expect(moveCursor(2, 'Escape', 5)).toBeNull();
    expect(moveCursor(null, 'Escape', 5)).toBeUndefined();
    expect(moveCursor(1, 'a', 5)).toBeUndefined();
    expect(moveCursor(null, 'ArrowRight', 0)).toBeUndefined();
  });
});

describe('Legend', () => {
  it('seriesClass 는 6색을 돌고 그 뒤로는 점선을 붙인다', () => {
    expect(seriesClass(0)).toBe('chart-s0');
    expect(seriesClass(7)).toBe('chart-s1 chart-dashed');
  });
  it('toggleSeries 는 마지막 보이는 계열을 끄지 않는다', () => {
    const a = toggleSeries(new Set(), 'a', ['a', 'b']);
    expect([...a]).toEqual(['a']);
    expect([...toggleSeries(a, 'b', ['a', 'b'])]).toEqual(['a']);
    expect([...toggleSeries(a, 'a', ['a', 'b'])]).toEqual([]);
  });
  it('토글 단추는 aria-pressed, 마지막 하나는 aria-disabled 이고 눌러도 알리지 않는다', () => {
    const onToggle = vi.fn();
    render(
      <I18nProvider>
        <Legend items={[{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]} hidden={new Set(['a'])} onToggle={onToggle} />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: 'A' }).getAttribute('aria-pressed')).toBe('false');
    const b = screen.getByRole('button', { name: 'B' });
    expect(b.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(b);
    expect(onToggle).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    expect(onToggle).toHaveBeenCalledWith('a');
  });
});

describe('ChartSurface', () => {
  function Host({ onActive }: { onActive: (i: number | null) => void }) {
    return (
      <I18nProvider>
        <ChartSurface
          title="테스트 차트"
          desc="점 3개"
          width={300}
          height={100}
          count={3}
          positionOf={(i) => ({ x: 50 + i * 100, y: 50 })}
          indexAt={() => -1}
          describe={(i) => `점 ${i + 1}`}
          tip={(i) => <span>값 {i + 1}</span>}
          onActive={onActive}
        >
          {(active) => <circle data-testid="dot" data-active={String(active === 0)} cx={50} cy={50} r={3} />}
        </ChartSurface>
      </I18nProvider>
    );
  }
  it('화살표로 지점을 옮기면 툴팁·읽기용 상태가 바뀌고, Esc 로 닫는다', () => {
    const onActive = vi.fn();
    render(<Host onActive={onActive} />);
    expect(screen.getByRole('img', { name: '테스트 차트' })).toBeTruthy();
    const group = screen.getByRole('group', { name: '테스트 차트' });
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 1');
    expect(screen.getByRole('status').textContent).toBe('점 1');
    expect(screen.getByTestId('dot').getAttribute('data-active')).toBe('true');
    fireEvent.keyDown(group, { key: 'End' });
    expect(screen.getByTestId('chart-tip').className).toContain('chart-tip-left');
    fireEvent.keyDown(group, { key: 'Escape' });
    expect(screen.queryByTestId('chart-tip')).toBeNull();
    expect(onActive.mock.calls.map((c) => c[0])).toEqual([0, 2, null]);
  });
  it('포커스를 잃으면 툴팁이 닫힌다', () => {
    render(<Host onActive={vi.fn()} />);
    const group = screen.getByRole('group', { name: '테스트 차트' });
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(screen.queryByTestId('chart-tip')).not.toBeNull();
    fireEvent.blur(group);
    expect(screen.queryByTestId('chart-tip')).toBeNull();
  });
  it('지점 수가 줄어 고른 지점이 범위 밖이 되면 닫고 범위 밖 인덱스를 부르지 않는다', () => {
    const describe = vi.fn((i: number) => `점 ${i + 1}`);
    const tip = vi.fn((i: number) => <span>값 {i + 1}</span>);
    const surface = (count: number) => (
      <I18nProvider>
        <ChartSurface title="테스트 차트" desc="d" width={300} height={100} count={count} positionOf={(i) => ({ x: 50 + i * 100, y: 50 })} indexAt={() => -1} describe={describe} tip={tip}>
          {(active) => <circle data-testid="dot" data-active={String(active)} cx={50} cy={50} r={3} />}
        </ChartSurface>
      </I18nProvider>
    );
    const { rerender } = render(surface(3));
    fireEvent.keyDown(screen.getByRole('group', { name: '테스트 차트' }), { key: 'End' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 3');
    describe.mockClear();
    tip.mockClear();
    rerender(surface(1));
    expect(screen.queryByTestId('chart-tip')).toBeNull();
    expect(screen.getByTestId('dot').getAttribute('data-active')).toBe('null');
    expect(describe.mock.calls.every((c) => c[0] < 1)).toBe(true);
    expect(tip.mock.calls.every((c) => c[0] < 1)).toBe(true);
  });
});

describe('ChartDataTable', () => {
  it('닫힌 details 안 표, 첫 열은 행 머리', () => {
    const { container } = render(
      <I18nProvider>
        <ChartDataTable title="표" columns={['항목', '값']} rows={[{ key: 'a', label: 'A', cells: ['1'] }, { key: 'b', label: 'B', cells: ['2'] }]} />
      </I18nProvider>,
    );
    const table = container.querySelector('.chart-data table')!;
    expect(container.querySelector('details')?.open).toBe(false);
    expect(table.querySelector('caption')?.textContent).toBe('표');
    expect(Array.from(table.querySelectorAll('thead th[scope="col"]')).map((th) => th.textContent)).toEqual(['항목', '값']);
    expect(Array.from(table.querySelectorAll('tbody th[scope="row"]')).map((th) => th.textContent)).toEqual(['A', 'B']);
    expect(Array.from(table.querySelectorAll('tbody td')).map((td) => td.textContent)).toEqual(['1', '2']);
  });
});

describe('containTipTop', () => {
  it('지점 가운데에 두되 범위를 넘으면 위·아래 끝에 붙이고, 범위보다 크면 위 끝', () => {
    expect(containTipTop(50, 20, 0, 100)).toBe(40);
    expect(containTipTop(5, 20, 0, 100)).toBe(0);
    expect(containTipTop(98, 20, 0, 100)).toBe(80);
    expect(containTipTop(30, 20, 25, 60)).toBe(25);
    expect(containTipTop(58, 20, 25, 60)).toBe(40);
    expect(containTipTop(10, 80, 0, 50)).toBe(0);
  });
});

describe('ChartSurface 포인터', () => {
  // jsdom 에는 PointerEvent 가 없어 좌표·pointerType 이 빠지므로, 테스트 안에서만 MouseEvent 로 대신한다.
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
  function Host({ onActive }: { onActive: (i: number | null) => void }) {
    return (
      <I18nProvider>
        <ChartSurface
          title="포인터 차트"
          desc="점 3개"
          width={300}
          height={100}
          count={3}
          positionOf={(i) => ({ x: 50 + i * 100, y: 50 })}
          indexAt={(x) => Math.floor(x / 100)}
          describe={(i) => `점 ${i + 1}`}
          tip={(i) => <span>값 {i + 1}</span>}
          onActive={onActive}
        >
          {() => <circle cx={50} cy={50} r={3} />}
        </ChartSurface>
      </I18nProvider>
    );
  }
  const svgOf = () => {
    const svg = screen.getByRole('img', { name: '포인터 차트' });
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 300, bottom: 100, width: 300, height: 100, x: 0, y: 0, toJSON: () => ({}) });
    return svg;
  };
  it('누르면(터치 탭) 그 자리의 지점을 고르고, 터치 포인터가 떠나도 닫지 않는다', () => {
    const onActive = vi.fn();
    render(<Host onActive={onActive} />);
    const svg = svgOf();
    fireEvent.pointerDown(svg, { clientX: 150, clientY: 50, pointerType: 'touch' });
    fireEvent.pointerUp(svg, { clientX: 150, clientY: 50, pointerType: 'touch' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 2');
    fireEvent.pointerLeave(svg, { pointerType: 'touch' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 2');
    fireEvent.pointerDown(svg, { clientX: 250, clientY: 50, pointerType: 'touch' });
    fireEvent.pointerUp(svg, { clientX: 250, clientY: 50, pointerType: 'touch' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 3');
    expect(onActive.mock.calls.map((c) => c[0])).toEqual([1, 2]);
  });
  it('마우스 포인터가 떠나면 닫는다', () => {
    const onActive = vi.fn();
    render(<Host onActive={onActive} />);
    const svg = svgOf();
    fireEvent.pointerMove(svg, { clientX: 50, clientY: 50, pointerType: 'mouse' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 1');
    fireEvent.pointerLeave(svg, { pointerType: 'mouse' });
    expect(screen.queryByTestId('chart-tip')).toBeNull();
    expect(onActive.mock.calls.map((c) => c[0])).toEqual([0, null]);
  });
  it('펜 포인터가 떠나도 닫는다', () => {
    const onActive = vi.fn();
    render(<Host onActive={onActive} />);
    const svg = svgOf();
    fireEvent.pointerMove(svg, { clientX: 50, clientY: 50, pointerType: 'pen' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 1');
    fireEvent.pointerLeave(svg, { pointerType: 'pen' });
    expect(screen.queryByTestId('chart-tip')).toBeNull();
    expect(onActive.mock.calls.map((c) => c[0])).toEqual([0, null]);
  });
  it('터치는 누르는 순간이 아니라 뗄 때 고르고, 터치 스크롤이 시작되면(pointercancel) 고르지 않고 열린 툴팁을 닫는다', () => {
    const onActive = vi.fn();
    render(<Host onActive={onActive} />);
    const svg = svgOf();
    fireEvent.pointerDown(svg, { clientX: 150, clientY: 50, pointerType: 'touch' });
    fireEvent.pointerUp(svg, { clientX: 150, clientY: 50, pointerType: 'touch' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 2');
    // 다른 막대 위에서 스크롤하려고 누르면: 누르는 순간에는 바꾸지 않고, 브라우저가 스크롤을 시작해 pointercancel 을 보내면 닫는다.
    fireEvent.pointerDown(svg, { clientX: 250, clientY: 50, pointerType: 'touch' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 2');
    fireEvent.pointerMove(svg, { clientX: 250, clientY: 60, pointerType: 'touch' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 2');
    fireEvent.pointerCancel(svg, { pointerType: 'touch' });
    expect(screen.queryByTestId('chart-tip')).toBeNull();
    expect(onActive.mock.calls.map((c) => c[0])).toEqual([1, null]);
  });
  it('터치로 누른 뒤 크게 움직였다 떼면 고르지 않는다', () => {
    const onActive = vi.fn();
    render(<Host onActive={onActive} />);
    const svg = svgOf();
    fireEvent.pointerDown(svg, { clientX: 150, clientY: 10, pointerType: 'touch' });
    fireEvent.pointerUp(svg, { clientX: 150, clientY: 60, pointerType: 'touch' });
    expect(screen.queryByTestId('chart-tip')).toBeNull();
    expect(onActive).not.toHaveBeenCalled();
  });
  function ScrollHost({ onActive }: { onActive: (i: number | null) => void }) {
    return (
      <div data-testid="scroll-box" style={{ overflowY: 'auto', maxHeight: '60px' }}>
        <I18nProvider>
          <ChartSurface
            title="포인터 차트"
            desc="점 3개"
            width={300}
            height={100}
            count={3}
            positionOf={(i) => ({ x: 50 + i * 100, y: 50 })}
            indexAt={(x) => Math.floor(x / 100)}
            describe={(i) => `점 ${i + 1}`}
            tip={(i) => <span>값 {i + 1}</span>}
            onActive={onActive}
            containTip
          >
            {() => <circle cx={50} cy={50} r={3} />}
          </ChartSurface>
        </I18nProvider>
      </div>
    );
  }
  it('툴팁을 가두는 스크롤 상자가 스크롤되면(포인터로 고른 경우) 닫는다', () => {
    const onActive = vi.fn();
    render(<ScrollHost onActive={onActive} />);
    const svg = svgOf();
    fireEvent.pointerMove(svg, { clientX: 150, clientY: 50, pointerType: 'mouse' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 2');
    fireEvent.scroll(screen.getByTestId('scroll-box'));
    expect(screen.queryByTestId('chart-tip')).toBeNull();
    expect(onActive.mock.calls.map((c) => c[0])).toEqual([1, null]);
  });
  it('키보드로 고른 지점은 스크롤 상자가 따라 스크롤해도 닫지 않는다', () => {
    const onActive = vi.fn();
    render(<ScrollHost onActive={onActive} />);
    fireEvent.keyDown(screen.getByRole('group', { name: '포인터 차트' }), { key: 'End' });
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 3');
    fireEvent.scroll(screen.getByTestId('scroll-box'));
    expect(screen.getByTestId('chart-tip').textContent).toBe('값 3');
  });
});

describe('ChartSurface 툴팁 세로 자리 다시 재기', () => {
  // 그림 영역·스크롤 상자 = 위 100px 에서 세로 100px, 툴팁 높이 40px 로 가정한다.
  const box = (top: number, height: number) => ({ left: 0, top, right: 300, bottom: top + height, width: 300, height, x: 0, y: top, toJSON: () => ({}) });
  function TipHost({ y, height, containTip }: { y: number; height: number; containTip: boolean }) {
    return (
      <div data-testid="scroll-box" style={{ overflowY: 'auto', maxHeight: '100px' }}>
        <I18nProvider>
          <ChartSurface
            title="자리 차트"
            desc="점 3개"
            width={300}
            height={height}
            count={3}
            positionOf={(i) => ({ x: 50 + i * 100, y })}
            indexAt={() => -1}
            describe={(i) => `점 ${i + 1}`}
            tip={(i) => <span>값 {i + 1}</span>}
            containTip={containTip}
          >
            {() => <circle cx={50} cy={50} r={3} />}
          </ChartSurface>
        </I18nProvider>
      </div>
    );
  }
  it('같은 지점에서 세로 자리·viewBox 높이·containTip 이 바뀌어도 px 자리를 다시 잰다', () => {
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('chart-tip')) return box(0, 40);
      return this.classList.contains('chart-plot') || (this as HTMLElement).dataset?.testid === 'scroll-box' ? box(100, 100) : box(0, 0);
    });
    try {
      const view = render(<TipHost y={50} height={100} containTip={false} />);
      fireEvent.keyDown(screen.getByRole('group', { name: '자리 차트' }), { key: 'Home' });
      const tip = () => screen.getByTestId('chart-tip');
      // 가두지 않으면 CSS 의 % 자리 그대로
      expect(tip().style.top).toBe('50%');
      // 같은 지점(0번)에서 가두기만 켠다: 지점 가운데(50px) - 툴팁 높이 절반(20px)
      view.rerender(<TipHost y={50} height={100} containTip />);
      expect([tip().style.top, tip().style.transform]).toEqual(['30px', 'translateX(12px)']);
      // 같은 지점의 세로 자리만 바뀐다: 80px - 20px
      view.rerender(<TipHost y={80} height={100} containTip />);
      expect(tip().style.top).toBe('60px');
      // viewBox 높이만 바뀐다: 80/200 × 100px = 40px, 40 - 20 = 20px
      view.rerender(<TipHost y={80} height={200} containTip />);
      expect(tip().style.top).toBe('20px');
    } finally {
      rect.mockRestore();
    }
  });
});
