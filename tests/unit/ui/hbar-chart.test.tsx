// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HBarChart, hbarLayout, type HBarItem } from '@shared/components/charts/HBarChart';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const ITEMS: HBarItem[] = [
  { key: 'a', label: 'A very long partner name', value: 40 },
  { key: 'b', label: 'Beta', value: 20 },
  { key: 'c', label: 'Gamma', value: 10 },
];

describe('HBarChart', () => {
  it('hbarLayout: 라벨 열을 뺀 폭, 줄 높이, 막대 길이', () => {
    const L = hbarLayout(ITEMS, 600);
    expect([L.plotW, L.height, L.rowY(2), L.max]).toEqual([386, 90, 58, 50]);
    expect(L.barW(40)).toBeCloseTo(308.8, 6);
  });
  it('긴 이름은 줄이고, 스크롤 상자 높이를 지키며, 위아래 키로 고른 항목을 알린다', () => {
    const onActive = vi.fn();
    const { container } = render(
      <I18nProvider>
        <HBarChart title="파트너" desc="세 항목" items={ITEMS} format={String} full={String} valueHeader="금액" maxHeight={120} onActive={onActive} />
      </I18nProvider>,
    );
    expect(container.querySelector('text.chart-label')?.textContent).toBe('A very long partn…');
    expect((screen.getByTestId('hbar-scroll') as HTMLElement).style.maxHeight).toBe('120px');
    const group = screen.getByRole('group', { name: '파트너' });
    fireEvent.keyDown(group, { key: 'ArrowDown' });
    fireEvent.keyDown(group, { key: 'ArrowDown' });
    expect(onActive.mock.calls.map((c) => c[0])).toEqual(['a', 'b']);
    expect(screen.getByTestId('chart-tip').textContent).toBe('Beta20');
  });

  describe('경계 입력', () => {
    const base = { title: '파트너', desc: '경계', format: String, full: String, valueHeader: '금액' };
    it('빈 목록은 빈 상태', () => {
      render(
        <I18nProvider>
          <HBarChart {...base} items={[]} />
        </I18nProvider>,
      );
      expect(screen.getByTestId('empty-state')).toBeTruthy();
    });
    it('값이 모두 0 이거나 NaN 이어도 막대 폭에 NaN 이 없다', () => {
      const { container } = render(
        <I18nProvider>
          <HBarChart {...base} items={[{ key: 'a', label: 'A', value: 0 }, { key: 'b', label: 'B', value: Number.NaN }]} />
        </I18nProvider>,
      );
      fireEvent.keyDown(screen.getByRole('group', { name: '파트너' }), { key: 'ArrowDown' });
      const attrs = Array.from(container.querySelectorAll('rect')).flatMap((r) => [r.getAttribute('x'), r.getAttribute('width')]);
      expect(attrs.some((v) => v === null || v.includes('NaN'))).toBe(false);
      expect(Array.from(container.querySelectorAll('rect.chart-sbar')).map((r) => r.getAttribute('width'))).toEqual(['0', '0']);
    });
    it('너비가 라벨 열보다 좁아도 음수 폭이 없다', () => {
      expect(hbarLayout(ITEMS, 100).plotW).toBe(0);
    });
    it('키보드로 아래 줄로 내려가면 스크롤 상자가 따라간다', () => {
      const many = Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, label: `L${i}`, value: i + 1 }));
      render(
        <I18nProvider>
          <HBarChart {...base} items={many} maxHeight={120} />
        </I18nProvider>,
      );
      const box = screen.getByTestId('hbar-scroll') as HTMLElement;
      Object.defineProperty(box, 'clientHeight', { value: 120, configurable: true });
      const group = screen.getByRole('group', { name: '파트너' });
      for (let i = 0; i < 20; i += 1) fireEvent.keyDown(group, { key: 'ArrowDown' });
      expect(box.scrollTop).toBeGreaterThan(0);
    });
  });
});

describe('HBarChart 툴팁 자리', () => {
  it('첫 줄은 상자 위 끝, 마지막 줄은 상자 아래 끝에 붙여 스크롤 상자 밖으로 나가지 않는다', () => {
    // 그림 영역 = 스크롤 상자 = 세로 90px(viewBox 600×90 을 그대로), 툴팁 높이 40px 로 가정한다.
    const box = (top: number, height: number) => ({ left: 0, top, right: 600, bottom: top + height, width: 600, height, x: 0, y: top, toJSON: () => ({}) });
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('chart-tip')) return box(0, 40);
      return this.classList.contains('chart-plot') || this.classList.contains('chart-hbar-scroll') ? box(100, 90) : box(0, 0);
    });
    try {
      render(
        <I18nProvider>
          <HBarChart title="파트너" desc="세 항목" items={ITEMS} format={String} full={String} valueHeader="금액" />
        </I18nProvider>,
      );
      const group = screen.getByRole('group', { name: '파트너' });
      const tip = () => screen.getByTestId('chart-tip');
      fireEvent.keyDown(group, { key: 'Home' });
      // 첫 항목은 막대가 길어 툴팁을 왼쪽으로 뒤집는다(세로 가운데 정렬만 뺀다).
      expect([tip().style.top, tip().style.transform]).toEqual(['0px', 'translateX(calc(-100% - 12px))']);
      fireEvent.keyDown(group, { key: 'ArrowDown' });
      expect(tip().style.top).toBe('25px');
      fireEvent.keyDown(group, { key: 'End' });
      expect(tip().style.top).toBe('50px');
    } finally {
      rect.mockRestore();
    }
  });
});

describe('HBarChart 포인터로 고른 반쯤 가려진 막대', () => {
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
  // 6줄(viewBox 600×168), 스크롤 상자의 보이는 영역은 세로 0~100. 3번 줄(y 84~110)은 아래가 반쯤 가려져 있다.
  const SIX = Array.from({ length: 6 }, (_, i) => ({ key: `k${i}`, label: `L${i}`, value: 60 - i * 5 }));
  /**
   * jsdom 은 scrollTop 을 바꿔도 scroll 이벤트를 보내지 않는다. 브라우저처럼 스크롤 위치가 바뀐 뒤 다음 프레임에
   * scroll 이벤트가 한 번 오도록, scrollTop 을 기록해 두고 frame() 에서 바뀐 경우에만 scroll 을 보낸다.
   */
  function setup() {
    const onActive = vi.fn();
    render(
      <I18nProvider>
        <HBarChart title="파트너" desc="여섯 항목" items={SIX} format={String} full={String} valueHeader="금액" maxHeight={100} onActive={onActive} />
      </I18nProvider>,
    );
    const box = screen.getByTestId('hbar-scroll') as HTMLElement;
    box.style.overflowY = 'auto';
    let pos = 0;
    let last = 0;
    Object.defineProperty(box, 'clientHeight', { value: 100, configurable: true });
    Object.defineProperty(box, 'clientWidth', { value: 600, configurable: true });
    Object.defineProperty(box, 'scrollTop', { get: () => pos, set: (v: number) => { pos = v; }, configurable: true });
    const frame = () => {
      if (pos === last) return;
      last = pos;
      fireEvent.scroll(box);
    };
    const userScroll = (to: number) => {
      pos = to;
      frame();
    };
    const svg = screen.getByRole('img', { name: '파트너' });
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 600, bottom: 168, width: 600, height: 168, x: 0, y: 0, toJSON: () => ({}) });
    return { onActive, box, svg, frame, userScroll, keys: () => onActive.mock.calls.map((c) => c[0]) };
  }
  const tipText = () => screen.queryByTestId('chart-tip')?.textContent ?? null;

  it.each(['mouse', 'touch'] as const)('%s 로 고르면 툴팁이 열린 채로 남고, 그 뒤 사용자가 스크롤하면 닫는다', (pointerType) => {
    const { box, svg, frame, userScroll, keys } = setup();
    fireEvent.pointerDown(svg, { clientX: 300, clientY: 95, pointerType });
    fireEvent.pointerUp(svg, { clientX: 300, clientY: 95, pointerType });
    frame();
    expect(tipText()).toBe('L345');
    expect(keys()).toEqual(['k3']);
    expect(box.scrollTop).toBe(0);
    userScroll(30);
    expect(tipText()).toBeNull();
    expect(keys()).toEqual(['k3', null]);
  });
  it('키보드로 고르면 상자가 따라 스크롤하고 그 스크롤에도 툴팁이 남는다', () => {
    const { box, frame, keys } = setup();
    const group = screen.getByRole('group', { name: '파트너' });
    for (let i = 0; i < 4; i += 1) fireEvent.keyDown(group, { key: 'ArrowDown' });
    frame();
    expect(box.scrollTop).toBe(10);
    expect(tipText()).toBe('L345');
    expect(keys()).toEqual(['k0', 'k1', 'k2', 'k3']);
  });
});
