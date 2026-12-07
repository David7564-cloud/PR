import { useI18n } from '@shared/i18n/I18nProvider';
import { EmptyState } from '../StatusViews';
import { ChartDataTable } from './ChartDataTable';
import { ChartSurface } from './ChartSurface';
import { heatLevel } from './geometry';
import { useChartWidth } from './useChartWidth';

export interface HeatAxisItem { key: string; label: string }
export const ROW_LABEL = 96;
export const COL_LABEL = 28;
export const CELL_W = 64;
export const CELL_H = 32;
/** 칸 폭을 칸에 맞춰 나눌 때 칸 하나의 최소 폭. 이보다 좁아지면 그림을 칸보다 넓게 두고 가로로 스크롤한다. */
export const MIN_CELL_W = 56;

/**
 * 열지도 좌표. width(잰 칸 폭)를 주면 라벨 열을 뺀 폭을 열 수로 나눠 칸 폭으로 쓰고(최소 MIN_CELL_W),
 * 주지 않으면 칸 폭은 CELL_W 다.
 */
export function heatLayout(rows: number, cols: number, width?: number) {
  const cellW = width === undefined || cols <= 0 ? CELL_W : Math.max(MIN_CELL_W, (width - ROW_LABEL) / cols);
  return {
    cellW,
    width: Math.round(ROW_LABEL + cols * cellW),
    height: COL_LABEL + rows * CELL_H,
    cellX: (c: number) => ROW_LABEL + c * cellW,
    cellY: (r: number) => COL_LABEL + r * CELL_H,
  };
}

export interface HeatmapProps {
  title: string;
  desc: string;
  rows: readonly HeatAxisItem[];
  cols: readonly HeatAxisItem[];
  /** values[r][c] */
  values: readonly (readonly number[])[];
  /** 칸 안 짧은 값 */
  format: (v: number) => string;
  full: (v: number) => string;
  /** 대체 표 왼쪽 위 머리글 */
  corner: string;
}

export function Heatmap({ title, desc, rows, cols, values, format, full, corner }: HeatmapProps) {
  const { t } = useI18n();
  const [measure, width] = useChartWidth<HTMLElement>(ROW_LABEL + cols.length * CELL_W);
  if (rows.length === 0 || cols.length === 0) return <EmptyState title={title} />;
  const L = heatLayout(rows.length, cols.length, width);
  const cellW = L.cellW;
  const max = Math.max(0, ...values.flat().filter((v) => Number.isFinite(v)));
  const at = (i: number) => ({ r: Math.floor(i / cols.length), c: i % cols.length });
  const val = (r: number, c: number) => {
    const v = values[r]?.[c];
    return v !== undefined && Number.isFinite(v) ? v : 0;
  };
  return (
    <figure ref={measure} className="chart chart-fluid chart-heat-wrap">
      <ChartSurface
        title={title}
        desc={desc}
        width={L.width}
        height={L.height}
        minWidth={L.width}
        count={rows.length * cols.length}
        rowSize={cols.length}
        positionOf={(i) => {
          const { r, c } = at(i);
          return { x: L.cellX(c) + cellW / 2, y: L.cellY(r) + CELL_H / 2 };
        }}
        indexAt={(x, y) => {
          const c = Math.floor((x - ROW_LABEL) / cellW);
          const r = Math.floor((y - COL_LABEL) / CELL_H);
          return r >= 0 && r < rows.length && c >= 0 && c < cols.length ? r * cols.length + c : -1;
        }}
        describe={(i) => {
          const { r, c } = at(i);
          return `${rows[r].label}, ${cols[c].label}, ${full(val(r, c))}`;
        }}
        tip={(i) => {
          const { r, c } = at(i);
          return (
            <>
              <b>{`${rows[r].label} × ${cols[c].label}`}</b>
              <div>{full(val(r, c))}</div>
            </>
          );
        }}
      >
        {(active) => (
          <>
            {cols.map((c, ci) => (
              <text key={c.key} className="chart-axis" x={L.cellX(ci) + cellW / 2} y={COL_LABEL - 10} textAnchor="middle">
                {c.label}
              </text>
            ))}
            {rows.map((r, ri) => (
              <g key={r.key}>
                <text className="chart-axis" x={ROW_LABEL - 8} y={L.cellY(ri) + CELL_H / 2 + 4} textAnchor="end">
                  {r.label}
                </text>
                {cols.map((c, ci) => {
                  const v = val(ri, ci);
                  const i = ri * cols.length + ci;
                  return (
                    <g key={c.key}>
                      <rect className={`chart-heat-${heatLevel(v, max)}${i === active ? ' chart-active' : ''}`} x={L.cellX(ci) + 1} y={L.cellY(ri) + 1} width={cellW - 2} height={CELL_H - 2} rx={3} />
                      <text className="chart-heat-label" x={L.cellX(ci) + cellW / 2} y={L.cellY(ri) + CELL_H / 2 + 4} textAnchor="middle">
                        {format(v)}
                      </text>
                    </g>
                  );
                })}
              </g>
            ))}
          </>
        )}
      </ChartSurface>
      <ul className="chart-heat-scale" aria-hidden="true">
        <li>{t('demoKit.chart.low')}</li>
        {[0, 1, 2, 3, 4, 5].map((lv) => (
          <li key={lv}>
            <svg width="14" height="14" viewBox="0 0 14 14">
              <rect className={`chart-heat-${lv}`} width="14" height="14" rx="2" />
            </svg>
          </li>
        ))}
        <li>{t('demoKit.chart.high')}</li>
      </ul>
      <ChartDataTable
        title={title}
        columns={[corner, ...cols.map((c) => c.label)]}
        rows={rows.map((r, ri) => ({ key: r.key, label: r.label, cells: cols.map((_, ci) => full(val(ri, ci))) }))}
      />
    </figure>
  );
}
