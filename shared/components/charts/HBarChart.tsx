import { useCallback, useRef } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { EmptyState } from '../StatusViews';
import { ChartDataTable } from './ChartDataTable';
import { ChartSurface } from './ChartSurface';
import { axisMax } from './geometry';
import { useChartWidth } from './useChartWidth';

export interface HBarItem { key: string; label: string; value: number }
/** 왼쪽 라벨 열 폭, 줄 높이, 오른쪽 값 라벨 자리, 위아래 여백 */
export const LABEL_W = 150;
export const ROW_H = 26;
const RIGHT = 64;
const PAD_T = 6;
const MAX_LABEL = 17;

export function hbarLayout(items: readonly HBarItem[], width: number) {
  const plotW = Math.max(0, width - LABEL_W - RIGHT);
  const max = axisMax(items.map((d) => d.value));
  return {
    plotW,
    max,
    height: PAD_T * 2 + items.length * ROW_H,
    rowY: (i: number) => PAD_T + i * ROW_H,
    barW: (v: number) => (max > 0 && Number.isFinite(v) ? (Math.max(0, v) / max) * plotW : 0),
  };
}

const short = (s: string) => (s.length > MAX_LABEL ? `${s.slice(0, MAX_LABEL)}…` : s);

/**
 * 고른 줄이 스크롤 상자의 보이는 영역 안에 들어오도록 scrollTop 을 맞춘다. 그림이 줄어 그려진 비율을 반영한다.
 * 키보드로 고른 줄에만 쓴다. 포인터로 고른 줄은 이미 눈에 보이는 자리를 가리킨 것이고, 여기서 스크롤하면
 * 그 스크롤이 "포인터로 고른 툴팁은 스크롤 상자가 스크롤되면 닫는다"(ChartSurface)에 걸려 고르자마자 닫히기 때문이다.
 */
function followRow(box: HTMLElement | null, i: number, width: number) {
  if (!box) return;
  const scale = box.clientWidth > 0 ? box.clientWidth / width : 1;
  const top = (PAD_T + i * ROW_H) * scale;
  const bottom = top + ROW_H * scale;
  if (top < box.scrollTop) box.scrollTop = top;
  else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
}

export interface HBarChartProps {
  title: string;
  desc: string;
  items: readonly HBarItem[];
  format: (v: number) => string;
  full: (v: number) => string;
  /** 대체 표의 값 열 머리글 */
  valueHeader: string;
  /** 칸 폭을 잴 수 없을 때(측정 전·테스트 환경)의 viewBox 폭. 재면 스크롤 상자 안쪽 폭(세로 스크롤 막대 제외)으로 다시 그린다. */
  width?: number;
  /** 이 높이를 넘으면 차트 안에서 세로로 스크롤한다(px) */
  maxHeight?: number;
  /** 고른 항목의 key. 닫으면 null. */
  onActive?: (key: string | null) => void;
}

export function HBarChart({ title, desc, items, format, full, valueHeader, width: fallbackWidth = 600, maxHeight = 360, onActive }: HBarChartProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [measure, width] = useChartWidth<HTMLDivElement>(fallbackWidth);
  // followRow 가 쓰는 scrollRef 와 폭 재기를 한 요소에 붙인다(참조가 매번 바뀌지 않게 고정).
  const boxRef = useCallback(
    (el: HTMLDivElement | null) => {
      scrollRef.current = el;
      measure(el);
    },
    [measure],
  );
  if (items.length === 0) return <EmptyState title={title} />;
  const L = hbarLayout(items, width);
  return (
    <figure className="chart chart-fluid">
      <div ref={boxRef} className="chart-hbar-scroll" data-testid="hbar-scroll" style={{ maxHeight: `${maxHeight}px` }}>
        <ChartSurface
          title={title}
          desc={desc}
          width={width}
          height={L.height}
          count={items.length}
          containTip
          positionOf={(i) => ({ x: LABEL_W + Math.min(L.barW(items[i].value), L.plotW / 2), y: L.rowY(i) + ROW_H / 2 })}
          indexAt={(_x, y) => {
            const i = Math.floor((y - PAD_T) / ROW_H);
            return i >= 0 && i < items.length ? i : -1;
          }}
          describe={(i) => `${items[i].label}, ${full(items[i].value)}`}
          tip={(i) => (
            <>
              <b>{items[i].label}</b>
              <div>{full(items[i].value)}</div>
            </>
          )}
          onActive={(i, via) => {
            if (i !== null && via === 'key') followRow(scrollRef.current, i, width);
            onActive?.(i === null ? null : items[i].key);
          }}
        >
          {(active) => (
            <>
              {items.map((d, i) => {
                const y = L.rowY(i);
                const w = L.barW(d.value);
                return (
                  <g key={d.key} className="chart-s0">
                    <text className="chart-label" x={LABEL_W - 8} y={y + ROW_H / 2 + 4} textAnchor="end">
                      {short(d.label)}
                    </text>
                    <rect className={i === active ? 'chart-sbar chart-active' : 'chart-sbar'} x={LABEL_W} y={y + 4} width={w} height={ROW_H - 8} rx={2} />
                    <text className="chart-axis" x={LABEL_W + w + 6} y={y + ROW_H / 2 + 4}>
                      {format(d.value)}
                    </text>
                  </g>
                );
              })}
            </>
          )}
        </ChartSurface>
      </div>
      <ChartDataTable title={title} columns={[t('demoKit.chart.label'), valueHeader]} rows={items.map((d) => ({ key: d.key, label: d.label, cells: [full(d.value)] }))} />
    </figure>
  );
}
