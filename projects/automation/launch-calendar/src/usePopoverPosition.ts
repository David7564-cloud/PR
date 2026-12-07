import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

/** 단추와 팝업 사이, 화면 가장자리와 팝업 사이 여백(px, 이 데모에서 정한 값). */
const GAP = 4;
const EDGE = 8;

/**
 * 열린 팝업을 화면 기준(position: fixed)으로 단추 바로 아래에 둔다.
 * 표 감싸개(가로 스크롤)와 넓은 화면의 좌우 스크롤 영역은 overflow 가 있어 absolute 팝업을 자른다(리스트가 한두 줄일 때 메뉴 아래가 잘림).
 * 화면 아래가 모자라면 단추 위로 올리고, 오른쪽이 모자라면 왼쪽으로 당긴다. 스크롤(어느 영역이든)·창 크기 변경 때 다시 잰다.
 * 첫 그림은 제자리(top·left auto)에 fixed 로 그려 보이게 두고(포커스를 받을 수 있게), 화면에 그리기 전에 자리를 잡는다.
 */
export function usePopoverPosition(anchor: RefObject<HTMLElement>, popup: RefObject<HTMLElement>, open: boolean): CSSProperties | undefined {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const p = popup.current;
      if (!a || !p) return;
      const w = p.offsetWidth;
      const h = p.offsetHeight;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      let top = a.bottom + GAP;
      if (top + h > vh - EDGE && a.top - GAP - h >= EDGE) top = a.top - GAP - h;
      const left = Math.max(EDGE, Math.min(a.left, vw - w - EDGE));
      setPos((prev) => (prev && prev.top === top && prev.left === left ? prev : { top, left }));
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, anchor, popup]);

  if (!open) return undefined;
  // 자리를 재기 전에는 top·left 를 auto(제자리)로 둔다. CSS 의 top: calc(100% + 4px) 가 fixed 에서는 화면 높이 기준이라 화면 밖으로 나가므로.
  return pos ? { position: 'fixed', top: pos.top, left: pos.left } : { position: 'fixed', top: 'auto', left: 'auto' };
}
