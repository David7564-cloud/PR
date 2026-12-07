import { useI18n } from '@shared/i18n/I18nProvider';
import { EmptyState } from '../StatusViews';
import { ChartDataTable } from './ChartDataTable';
import { ChartSurface } from './ChartSurface';
import { areaPath, nearestIndex, plotBox, pointX, xTickIndexes, yScale } from './geometry';
import { Legend, seriesClass } from './Legend';
import { useChartWidth } from './useChartWidth';

export interface ShareInput { key: string; label: string; values: readonly number[] }
export interface ShareBand { key: string; label: string; shares: number[]; bottom: number[]; top: number[] }

/** NaN·음수·빈 값은 0 으로 본다. */
const pos = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);

/** 시점마다 계열 값을 합계 대비 비중으로 바꾸고, 앞 계열부터 아래에 쌓은 위·아래 경계. 합계가 0 인 시점은 0. */
export function shareBands(count: number, series: readonly ShareInput[]): ShareBand[] {
  const totals = Array.from({ length: count }, (_, i) => series.reduce((s, x) => s + pos(x.values[i]), 0));
  const acc = new Array<number>(count).fill(0);
  return series.map((s) => {
    const shares = totals.map((tot, i) => (tot > 0 ? pos(s.values[i]) / tot : 0));
    const bottom = acc.slice();
    shares.forEach((v, i) => {
      acc[i] += v;
    });
    return { key: s.key, label: s.label, shares, bottom, top: acc.slice() };
  });
}

const pct = (s: number) => `${(s * 100).toFixed(1)}%`;

export interface AreaShareChartProps {
  title: string;
  desc: string;
  categories: readonly string[];
  series: readonly ShareInput[];
  full: (v: number) => string;
  /** 칸 폭을 잴 수 없을 때(측정 전·테스트 환경)의 viewBox 폭. 재면 칸 폭으로 다시 그린다. */
  width?: number;
  height?: number;
}

export function AreaShareChart({ title, desc, categories, series, full, width: fallbackWidth = 640, height = 240 }: AreaShareChartProps) {
  const { t } = useI18n();
  const [measure, width] = useChartWidth<HTMLElement>(fallbackWidth);
  const n = categories.length;
  if (n === 0 || series.length === 0) return <EmptyState title={title} />;
  const bands = shareBands(n, series);
  const box = plotBox(width, height);
  const y = yScale(1, box);
  // 시점이 하나면 면이 보이도록 같은 값을 양 끝에 둔다.
  const span = Math.max(2, n);
  const x = (i: number) => pointX(i, span, box);
  const pick = (i: number) => (n === 1 ? 0 : i);
  const stretch = (arr: readonly number[]) => (n === 1 ? [arr[0], arr[0]] : arr);
  return (
    <figure ref={measure} className="chart chart-fluid">
      <ChartSurface
        title={title}
        desc={desc}
        width={width}
        height={height}
        count={n}
        positionOf={(i) => ({ x: x(n === 1 ? 0.5 : i), y: y(0.5) })}
        indexAt={(px) => pick(nearestIndex(px, span, box, 'point'))}
        describe={(i) => `${categories[i]}, ${bands.map((b) => `${b.label} ${pct(b.shares[i])}`).join(', ')}`}
        tip={(i) => (
          <>
            <b>{categories[i]}</b>
            <ul>
              {bands.map((b) => (
                <li key={b.key}>{`${b.label}: ${pct(b.shares[i])}`}</li>
              ))}
            </ul>
          </>
        )}
      >
        {(active) => (
          <>
            {bands.map((b, k) => (
              <g key={b.key} className={seriesClass(k)}>
                <path className="chart-sarea" d={areaPath(stretch(b.top), stretch(b.bottom), x, y)} />
              </g>
            ))}
            {[0, 0.5, 1].map((v) => (
              <text key={v} className="chart-axis" x={box.left - 6} y={y(v) + 4} textAnchor="end">
                {`${v * 100}%`}
              </text>
            ))}
            {active !== null && <line className="chart-cursor" x1={x(n === 1 ? 0.5 : active)} x2={x(n === 1 ? 0.5 : active)} y1={box.top} y2={box.top + box.height} />}
            {xTickIndexes(categories, box.width, 'point').map((i) => (
              <text key={`x${i}`} className="chart-axis" x={x(n === 1 ? 0.5 : i)} y={height - 10} textAnchor={n > 1 && i === n - 1 ? 'end' : 'middle'}>
                {categories[i]}
              </text>
            ))}
          </>
        )}
      </ChartSurface>
      <Legend items={bands.map((b, k) => ({ key: b.key, label: b.label, index: k }))} />
      <ChartDataTable
        title={title}
        columns={[t('demoKit.chart.label'), ...bands.map((b) => b.label)]}
        rows={categories.map((c, i) => ({ key: String(i), label: c, cells: series.map((s, k) => `${pct(bands[k].shares[i])} (${full(pos(s.values[i]))})`) }))}
      />
    </figure>
  );
}
