import type { ReactNode } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { EmptyState } from '../StatusViews';
import { ChartDataTable } from './ChartDataTable';
import { ChartSurface } from './ChartSurface';
import { axisMax, bandX, linePath, nearestIndex, plotBox, xTickIndexes, yScale } from './geometry';
import { Legend, seriesClass } from './Legend';
import { useChartWidth } from './useChartWidth';

export interface ComboPoint { label: string; bar: number; line: number }
export interface ComboChartProps {
  title: string;
  desc: string;
  data: readonly ComboPoint[];
  barLabel: string;
  lineLabel: string;
  /** 축 눈금 형식(짧게) */
  formatBar: (v: number) => string;
  formatLine: (v: number) => string;
  /** 툴팁·표 형식(전체 숫자) */
  fullBar: (v: number) => string;
  fullLine: (v: number) => string;
  /** 툴팁 아래에 덧붙일 내용(예: 그 구간 TOP 10) */
  extraTip?: (i: number) => ReactNode;
  /** 칸 폭을 잴 수 없을 때(측정 전·테스트 환경)의 viewBox 폭. 재면 칸 폭으로 다시 그린다. */
  width?: number;
  height?: number;
}

/** 막대(왼쪽 축)와 선(오른쪽 축)의 좌표. 두 축은 각자 최댓값을 올려 잡는다. */
export function comboLayout(data: readonly ComboPoint[], width: number, height: number) {
  const box = plotBox(width, height);
  const barMax = axisMax(data.map((d) => d.bar));
  const lineMax = axisMax(data.map((d) => d.line));
  return {
    box,
    barMax,
    lineMax,
    band: data.length > 0 ? box.width / data.length : 0,
    x: (i: number) => bandX(i, data.length, box),
    yBar: yScale(barMax, box),
    yLine: yScale(lineMax, box),
  };
}

const fin = (v: number): number => (Number.isFinite(v) ? v : 0);

export function ComboChart({ title, desc, data, barLabel, lineLabel, formatBar, formatLine, fullBar, fullLine, extraTip, width: fallbackWidth = 640, height = 260 }: ComboChartProps) {
  const { t } = useI18n();
  const [measure, width] = useChartWidth<HTMLElement>(fallbackWidth);
  if (data.length === 0) return <EmptyState title={title} />;
  const L = comboLayout(data, width, height);
  const bottom = L.box.top + L.box.height;
  const right = L.box.left + L.box.width;
  const barW = Math.max(1, L.band * 0.6);
  return (
    <figure ref={measure} className="chart chart-fluid">
      <ChartSurface
        title={title}
        desc={desc}
        width={width}
        height={height}
        count={data.length}
        positionOf={(i) => ({ x: L.x(i), y: L.yBar(fin(data[i].bar)) })}
        indexAt={(x) => nearestIndex(x, data.length, L.box, 'band')}
        describe={(i) => `${data[i].label}, ${barLabel} ${fullBar(data[i].bar)}, ${lineLabel} ${fullLine(data[i].line)}`}
        tip={(i) => (
          <>
            <b>{data[i].label}</b>
            <div>{`${barLabel}: ${fullBar(data[i].bar)}`}</div>
            <div>{`${lineLabel}: ${fullLine(data[i].line)}`}</div>
            {extraTip?.(i)}
          </>
        )}
      >
        {(active) => (
          <>
            {[0, 0.5, 1].map((k) => {
              const yy = L.yBar(L.barMax * k);
              return (
                <g key={k}>
                  <line className="chart-grid" x1={L.box.left} x2={right} y1={yy} y2={yy} />
                  <text className="chart-axis" x={L.box.left - 6} y={yy + 4} textAnchor="end">
                    {formatBar(L.barMax * k)}
                  </text>
                  <text className="chart-axis" x={right + 6} y={yy + 4} textAnchor="start">
                    {formatLine(L.lineMax * k)}
                  </text>
                </g>
              );
            })}
            <g className={seriesClass(0)}>
              {data.map((d, i) => {
                const top = L.yBar(fin(d.bar));
                return <rect key={i} className={i === active ? 'chart-sbar chart-active' : 'chart-sbar'} x={L.x(i) - barW / 2} y={top} width={barW} height={Math.max(0, bottom - top)} rx={2} />;
              })}
            </g>
            <g className={seriesClass(2)}>
              <path className="chart-sline" d={linePath(data.map((d) => (Number.isFinite(d.line) ? d.line : null)), L.x, L.yLine)} />
              {data.length <= 60 && data.map((d, i) => Number.isFinite(d.line) && <circle key={i} className="chart-sdot" cx={L.x(i)} cy={L.yLine(d.line)} r={i === active ? 4 : 2.5} />)}
            </g>
            {xTickIndexes(data.map((d) => d.label), L.box.width, 'band').map((i) => (
              <text key={`x${i}`} className="chart-axis" x={L.x(i)} y={height - 10} textAnchor="middle">
                {data[i].label}
              </text>
            ))}
          </>
        )}
      </ChartSurface>
      <Legend items={[{ key: 'bar', label: barLabel, index: 0 }, { key: 'line', label: lineLabel, index: 2 }]} />
      <ChartDataTable
        title={title}
        columns={[t('demoKit.chart.label'), barLabel, lineLabel]}
        rows={data.map((d, i) => ({ key: String(i), label: d.label, cells: [fullBar(d.bar), fullLine(d.line)] }))}
      />
    </figure>
  );
}
