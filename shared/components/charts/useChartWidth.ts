import { useLayoutEffect, useState } from 'react';

/**
 * 차트가 놓인 칸의 실제 폭(CSS px, 정수)을 잰다. 차트는 이 값을 viewBox 폭으로 써서 다시 그린다.
 * 그러면 svg 1 단위 = 화면 1px 이 되어 축·라벨 글자가 칸 폭과 상관없이 CSS 에 적은 크기(11px)로 보인다.
 *
 * 돌려주는 ref 는 콜백 ref 다: 차트가 빈 상태였다가 나중에 그려져도(요소가 새로 붙어도) 그때부터 잰다.
 * 그리기 전(layout effect)에 한 번 바로 재어 기본 폭으로 그린 화면이 비치지 않게 하고, 그 뒤는 ResizeObserver 로 따라간다.
 * ResizeObserver 가 없거나(테스트 환경) 잰 폭이 0 이면(숨은 칸) fallback 을 쓴다.
 * 잰 폭은 내림한다(반올림·올림하면 소수 폭 칸에서 그림이 칸보다 0.5px 넓어져 가로 스크롤 상자가 넘칠 수 있다).
 * 내림한 값이 같으면 상태를 바꾸지 않아 다시 그리지 않는다.
 */
export function useChartWidth<T extends HTMLElement>(fallback: number): [(el: T | null) => void, number] {
  const [el, setEl] = useState<T | null>(null);
  const [measured, setMeasured] = useState(0);
  useLayoutEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const apply = (w: number) => {
      const r = Math.floor(w);
      if (r > 0) setMeasured((prev) => (prev === r ? prev : r));
    };
    apply(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) apply(e.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, measured > 0 ? measured : fallback];
}
