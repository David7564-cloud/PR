import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';

/**
 * 키 하나를 눌렀을 때의 다음 지점. 좌우는 1칸, 위아래는 rowSize 칸(열지도의 한 줄), Home·End 는 양 끝.
 * Esc 는 열린 지점을 닫는다(null). 처리하지 않는 키이거나 지점이 없으면 undefined.
 */
export function moveCursor(cur: number | null, key: string, count: number, rowSize = 1): number | null | undefined {
  if (count <= 0) return undefined;
  const last = count - 1;
  switch (key) {
    case 'ArrowRight':
      return cur === null ? 0 : Math.min(cur + 1, last);
    case 'ArrowLeft':
      return cur === null ? 0 : Math.max(cur - 1, 0);
    case 'ArrowDown':
      return cur === null ? 0 : cur + rowSize <= last ? cur + rowSize : cur;
    case 'ArrowUp':
      return cur === null ? 0 : cur - rowSize >= 0 ? cur - rowSize : cur;
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'Escape':
      return cur === null ? undefined : null;
    default:
      return undefined;
  }
}

/**
 * 툴팁 위쪽 끝의 세로 자리(px). 지점(anchor) 가운데에 두되, [lo, hi] 를 넘으면 위·아래 끝에 붙인다.
 * 툴팁이 범위보다 크면 위 끝(lo)에 둔다.
 */
export function containTipTop(anchor: number, tipH: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(anchor - tipH / 2, hi - tipH));
}

/**
 * 내용을 잘라 내는(overflow 가 visible 이 아닌) 가장 가까운 조상.
 * overflowY 계산값으로 본다: overflow-x 만 auto 로 둔 조상도 CSS 규칙상 overflowY 계산값이 auto 가 되어 여기서 잡힐 수 있다.
 * 계산값이 빈 문자열이면(브라우저에서는 생기지 않고 스타일시트 없는 테스트 환경에서만 생긴다) 잘라 내지 않는 것으로 본다.
 */
function clipAncestor(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY && overflowY !== 'visible') return p;
  }
  return null;
}

/** 터치를 탭으로 보는 최대 이동 거리(CSS px). 이보다 크게 움직였다 떼면 고르지 않는다. */
const TAP_SLOP = 10;

/** 지점을 고른 방법. 키보드(key)인지 마우스·펜·터치(pointer)인지. */
export type ChartPickVia = 'key' | 'pointer';

export interface ChartSurfaceProps {
  title: string;
  desc: string;
  /** SVG viewBox 크기 */
  width: number;
  height: number;
  /**
   * 그림 영역(.chart-plot)과 svg 를 이 폭(CSS px) 아래로 줄이지 않는다. 칸보다 넓은 그림(열지도)은 바깥 상자에서 가로로 스크롤한다.
   * 툴팁 left(%)는 .chart-plot 폭 기준이라, .chart-plot 도 함께 넓혀야 스크롤된 그림 위의 지점에 맞게 뜬다.
   */
  minWidth?: number;
  /** 키보드로 옮겨 다닐 지점 수 */
  count: number;
  rowSize?: number;
  /** 지점 i 의 툴팁 자리(viewBox 좌표) */
  positionOf: (i: number) => { x: number; y: number };
  /** 포인터 위치(viewBox 좌표)의 지점. 없으면 -1. */
  indexAt: (x: number, y: number) => number;
  /** 읽기용 한 줄(화면 읽기 프로그램의 상태 알림) */
  describe: (i: number) => string;
  tip: (i: number) => ReactNode;
  /** 고른 지점이 바뀔 때. via 는 마지막으로 지점을 고른 방법(닫힐 때는 닫기 직전 값). */
  onActive?: (i: number | null, via: ChartPickVia) => void;
  /** 툴팁을 그림 영역과 잘라 내는 조상(스크롤 상자)의 보이는 범위 안에 세로로 가둔다. */
  containTip?: boolean;
  /** SVG 안 그림. 지금 고른 지점을 받는다. */
  children: (active: number | null) => ReactNode;
}

/**
 * 차트 공통 틀. 그림 묶음(role=group)에 포커스를 두고 화살표로 지점을 옮기면 툴팁과 숨은 상태 알림이 바뀐다.
 * 마우스·펜은 포인터 위치에서 가장 가까운 지점을 고르고 포인터가 떠나면 닫는다. 터치는 누른 자리에서 거의 움직이지 않고 뗐을 때(탭) 고른다.
 * 누르는 순간 고르면 차트 위에서 스크롤만 하려 해도 지점(과 그에 묶인 미리보기)이 바뀌기 때문이다.
 * 터치 스크롤이 시작되면(pointercancel) 닫고, 터치 포인터가 떠나도 닫지 않으며 포커스를 잃으면 닫는다.
 * 툴팁을 가두는 스크롤 상자가 스크롤되면 포인터로 고른 툴팁은 닫는다(키보드로 고른 지점은 상자가 따라 스크롤하므로 그대로 둔다).
 * onActive 는 고른 방법(via)도 함께 받는다.
 * 툴팁은 오른쪽 절반에서는 왼쪽으로 뒤집어 화면 밖으로 나가지 않게 한다.
 */
export function ChartSurface({ title, desc, width, height, minWidth, count, rowSize, positionOf, indexAt, describe, tip, onActive, containTip = false, children }: ChartSurfaceProps) {
  const { t } = useI18n();
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const shown = active !== null && active < count ? active : null;
  // 지점 수가 바뀌면 고른 지점을 닫는다
  useEffect(() => {
    if (active !== null) onActive?.(null, via.current);
    setActive(null);
  }, [count]);
  // 마지막으로 지점을 고른 방법. 스크롤 상자가 스크롤될 때 포인터로 고른 툴팁만 닫고,
  // onActive 로 넘겨 키보드로 고른 지점만 스크롤 상자를 따라 움직이게 하는 데 쓴다.
  const via = useRef<ChartPickVia>('pointer');
  const set = (i: number | null) => {
    if (i === active) return;
    setActive(i);
    onActive?.(i, via.current);
  };
  // 터치를 누른 자리(뗄 때 탭인지 판정). 스크롤이 시작되거나(pointercancel) 떼면 지운다.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = moveCursor(active, e.key, count, rowSize);
    if (next === undefined) return;
    e.preventDefault();
    via.current = 'key';
    set(next);
  };
  const onPoint = (e: PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const i = indexAt(((e.clientX - rect.left) / rect.width) * width, ((e.clientY - rect.top) / rect.height) * height);
    via.current = 'pointer';
    set(i >= 0 ? i : null);
  };
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') touchStart.current = { x: e.clientX, y: e.clientY };
    else onPoint(e);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'touch') onPoint(e);
  };
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (e.pointerType === 'touch' && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= TAP_SLOP) onPoint(e);
  };
  const onCancel = () => {
    touchStart.current = null;
    set(null);
  };
  const pos = shown !== null ? positionOf(shown) : null;
  const left = pos !== null && pos.x > width / 2;
  // 툴팁 높이를 재어 세로 자리를 px 로 고친다(크기를 잴 수 없으면 CSS 의 가운데 정렬을 그대로 둔다).
  // 고른 지점(shown)·좌우 방향(left)·지점의 세로 자리(pos.y)·viewBox 높이·가두기 여부가 바뀔 때 다시 잰다.
  // 다시 그릴 때 React 가 top 을 % 값으로 되돌리므로, 자리를 정하는 값이 바뀌면 빠짐없이 다시 재야 한다.
  useLayoutEffect(() => {
    const tipEl = tipRef.current;
    const plotEl = plotRef.current;
    if (!containTip || !tipEl || !plotEl || !pos) return;
    const plot = plotEl.getBoundingClientRect();
    const tipH = tipEl.getBoundingClientRect().height;
    if (plot.height === 0 || tipH === 0) return;
    const clip = clipAncestor(plotEl)?.getBoundingClientRect();
    const lo = Math.max(0, clip && clip.height > 0 ? clip.top - plot.top : 0);
    const hi = Math.min(plot.height, clip && clip.height > 0 ? clip.bottom - plot.top : plot.height);
    tipEl.style.top = `${containTipTop((pos.y / height) * plot.height, tipH, lo, hi)}px`;
    tipEl.style.transform = left ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)';
  }, [shown, left, pos?.y, height, containTip]);
  // 툴팁을 가두는 스크롤 상자가 스크롤되면 포인터로 고른 툴팁은 자리가 어긋나므로 닫는다.
  // 포인터로 고를 때는 상자를 따라 스크롤하지 않으므로(HBarChart), 여기 오는 스크롤은 사용자 스크롤이다.
  useEffect(() => {
    const plotEl = plotRef.current;
    if (!containTip || shown === null || !plotEl) return;
    const clip = clipAncestor(plotEl);
    if (!clip) return;
    const onScroll = () => {
      if (via.current !== 'pointer') return;
      setActive(null);
      onActive?.(null, 'pointer');
    };
    clip.addEventListener('scroll', onScroll, { passive: true });
    return () => clip.removeEventListener('scroll', onScroll);
  }, [containTip, shown]);
  return (
    <div className="chart-kit">
      <div ref={plotRef} className="chart-plot" style={minWidth ? { minWidth: `${minWidth}px` } : undefined} tabIndex={0} role="group" aria-label={title} aria-describedby={`${id}-hint`} onKeyDown={onKey} onBlur={() => set(null)}>
        <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} style={minWidth ? { minWidth: `${minWidth}px` } : undefined} role="img" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel} onPointerLeave={(e) => e.pointerType !== 'touch' && set(null)}>
          <title id={`${id}-t`}>{title}</title>
          <desc id={`${id}-d`}>{desc}</desc>
          {children(shown)}
        </svg>
        {shown !== null && pos && (
          <div
            ref={tipRef}
            data-testid="chart-tip"
            aria-hidden="true"
            className={left ? 'chart-tip chart-tip-left' : 'chart-tip'}
            style={{ left: `${(pos.x / width) * 100}%`, top: `${(pos.y / height) * 100}%` }}
          >
            {tip(shown)}
          </div>
        )}
      </div>
      <p id={`${id}-hint`} className="sr-only">
        {t('demoKit.chart.keyHint')}
      </p>
      <p className="sr-only" role="status">
        {shown !== null ? describe(shown) : ''}
      </p>
    </div>
  );
}
