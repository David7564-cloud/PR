import { useState } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { EmptyState } from '../StatusViews';
import { ChartDataTable } from './ChartDataTable';
import { ChartSurface } from './ChartSurface';
import { axisMax, linePath, nearestIndex, plotBox, pointX, xTickIndexes, yScale } from './geometry';
import { Legend, seriesClass, toggleSeries } from './Legend';
import { useChartWidth } from './useChartWidth';

export interface LineSeries { key: string; label: string; values: readonly (number | null)[] }
export interface MultiLineChartProps {
  title: string;
  desc: string;
  categories: readonly string[];
  series: readonly LineSeries[];
  format: (v: number) => string;
  full: (v: number) => string;
  /** 칸 폭을 잴 수 없을 때(측정 전·테스트 환경)의 viewBox 폭. 재면 칸 폭으로 다시 그린다. */
  width?: number;
  height?: number;
  /** 범례 토글을 쓸지(기본 true) */
  toggle?: boolean;
}

/** 숨기지 않은 계열의 값으로 잡은 축 최댓값. */
export function visibleMax(series: readonly LineSeries[], hidden: ReadonlySet<string>): number {
  return axisMax(series.filter((s) => !hidden.has(s.key)).flatMap((s) => s.values.filter((v): v is number => v !== null)));
}

const num = (v: number | null | undefined): number | null => (v === null || v === undefined || !Number.isFinite(v) ? null : v);

export function MultiLineChart({ title, desc, categories, series, format, full, width: fallbackWidth = 640, height = 240, toggle = true }: MultiLineChartProps) {
  const { t } = useI18n();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [measure, width] = useChartWidth<HTMLElement>(fallbackWidth);
  if (categories.length === 0 || series.length === 0) return <EmptyState title={title} />;
  // 계열이 바뀌어 숨김 집합이 모든 계열을 덮으면 모두 보인다(마지막 하나는 숨기지 않는 규칙).
  const off: ReadonlySet<string> = series.every((s) => hidden.has(s.key)) ? new Set() : hidden;
  const shown = series.filter((s) => !off.has(s.key));
  const n = categories.length;
  const box = plotBox(width, height);
  const max = visibleMax(series, off);
  const y = yScale(max, box);
  const x = (i: number) => pointX(i, n, box);
  const bottom = box.top + box.height;
  const val = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : full(v));
  return (
    <figure ref={measure} className="chart chart-fluid">
      <ChartSurface
        title={title}
        desc={desc}
        width={width}
        height={height}
        count={n}
        positionOf={(i) => ({ x: x(i), y: y(Math.max(0, ...shown.map((s) => num(s.values[i]) ?? 0))) })}
        indexAt={(px) => nearestIndex(px, n, box, 'point')}
        describe={(i) => `${categories[i]}, ${shown.map((s) => `${s.label} ${val(s.values[i])}`).join(', ')}`}
        tip={(i) => (
          <>
            <b>{categories[i]}</b>
            <ul>
              {shown.map((s) => (
                <li key={s.key}>{`${s.label}: ${val(s.values[i])}`}</li>
              ))}
            </ul>
          </>
        )}
      >
        {(active) => (
          <>
            {[0, max / 2, max].map((v) => (
              <g key={v}>
                <line className="chart-grid" x1={box.left} x2={box.left + box.width} y1={y(v)} y2={y(v)} />
                <text className="chart-axis" x={box.left - 6} y={y(v) + 4} textAnchor="end">
                  {format(v)}
                </text>
              </g>
            ))}
            {active !== null && <line className="chart-cursor" x1={x(active)} x2={x(active)} y1={box.top} y2={bottom} />}
            {series.map((s, k) => {
              if (off.has(s.key)) return null;
              const nv = active === null ? null : num(s.values[active]);
              return (
                <g key={s.key} className={seriesClass(k)}>
                  <path className="chart-sline" d={linePath(s.values, x, y)} />
                  {active !== null && nv !== null && <circle className="chart-sdot" cx={x(active)} cy={y(nv)} r={4} />}
                </g>
              );
            })}
            {xTickIndexes(categories, box.width, 'point').map((i) => (
              <text key={`x${i}`} className="chart-axis" x={x(i)} y={height - 10} textAnchor={n > 1 && i === n - 1 ? 'end' : 'middle'}>
                {categories[i]}
              </text>
            ))}
          </>
        )}
      </ChartSurface>
      <Legend
        items={series.map((s, k) => ({ key: s.key, label: s.label, index: k }))}
        hidden={off}
        onToggle={toggle ? (key) => setHidden((h) => toggleSeries(h, key, series.map((s) => s.key))) : undefined}
      />
      <ChartDataTable
        title={title}
        columns={[t('demoKit.chart.label'), ...series.map((s) => s.label)]}
        rows={categories.map((c, i) => ({ key: String(i), label: c, cells: series.map((s) => val(s.values[i])) }))}
      />
    </figure>
  );
}
