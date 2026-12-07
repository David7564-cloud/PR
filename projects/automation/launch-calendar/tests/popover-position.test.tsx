// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePopoverPosition } from '../src/usePopoverPosition';

/** 단추 자리(rect)와 팝업 크기를 정해 두고 훅이 고른 자리를 본다. 창은 1000x600 으로 둔다. */
function Probe({ rect, size, open }: { rect: Partial<DOMRect>; size: [number, number]; open: boolean }) {
  const anchor = useRef<HTMLButtonElement | null>(null);
  const popup = useRef<HTMLDivElement | null>(null);
  const style = usePopoverPosition(anchor, popup, open);
  return (
    <>
      <button
        ref={(el) => {
          anchor.current = el;
          if (el) el.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {}, ...rect }) as DOMRect;
        }}
      />
      {open && (
        <div
          data-testid="pop"
          style={style}
          ref={(el) => {
            popup.current = el;
            if (el) {
              Object.defineProperty(el, 'offsetWidth', { configurable: true, value: size[0] });
              Object.defineProperty(el, 'offsetHeight', { configurable: true, value: size[1] });
            }
          }}
        />
      )}
    </>
  );
}

function place(rect: Partial<DOMRect>, size: [number, number]) {
  render(<Probe rect={rect} size={size} open />);
  const el = document.querySelector<HTMLElement>('[data-testid="pop"]')!;
  return { position: el.style.position, top: el.style.top, left: el.style.left };
}

afterEach(() => vi.restoreAllMocks());

describe('usePopoverPosition', () => {
  const screenSize = () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600);
  };

  it('단추 바로 아래에 화면 기준(fixed)으로 둔다', () => {
    screenSize();
    expect(place({ top: 100, bottom: 124, left: 200 }, [180, 150])).toEqual({ position: 'fixed', top: '128px', left: '200px' });
  });
  it('화면 아래가 모자라면 단추 위로 올린다', () => {
    screenSize();
    expect(place({ top: 500, bottom: 524, left: 200 }, [180, 150])).toEqual({ position: 'fixed', top: '346px', left: '200px' });
  });
  it('오른쪽이 모자라면 화면 안으로 당긴다', () => {
    screenSize();
    expect(place({ top: 100, bottom: 124, left: 950 }, [180, 150])).toEqual({ position: 'fixed', top: '128px', left: '812px' });
  });
  it('스크롤하면 다시 잰다', () => {
    screenSize();
    const rect = { top: 100, bottom: 124, left: 200 };
    render(<Probe rect={rect} size={[180, 150]} open />);
    rect.top = 40;
    rect.bottom = 64;
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(document.querySelector<HTMLElement>('[data-testid="pop"]')!.style.top).toBe('68px');
  });
});
