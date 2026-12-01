import { useId, type ReactNode } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { EmptyState } from './StatusViews';

/**
 * 의존성 없는 SVG 차트. 차트 라이브러리를 쓰지 않는다(번들 스캐너 오탐·CSP·크기).
 * 선·점은 --accent-text, 막대 면은 --accent(테두리 --accent-edge). 데이터 표 대체를 항상 함께 낸다.
 * 값은 0 이상의 유한한 수를 기대한다: 유한하지 않은 값(NaN·Infinity)은 빼고, 음수는 0 으로 그린다(데이터 표에는 원래 값).
 */
export interface ChartPoint { label: string; value: number }
export interface ChartProps {
  title: string;
  desc?: string;
  data: readonly ChartPoint[];
  width?: number;
  height?: number;
  /** 축 눈금 형식(예: 좁은 축에 맞춘 1.2M 같은 짧은 형식). 데이터 표에는 쓰지 않는다. */
  format?: (v: number) => string;
  /** 데이터 표 값 형식. 기본은 천 단위 구분이 있는 전체 숫자(표는 정확한 값을 읽는 곳이므로 짧게 줄이지 않음). */
  tableFormat?: (v: number) => string;
}

const PAD = { top: 12, right: 12, bottom: 30, left: 48 };

export function scaleLinear(domain: [number, number], range: [number, number]): (v: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  return (v) => (span === 0 ? r0 : r0 + ((v - d0) / span) * (r1 - r0));
}

/** 축 최댓값을 1·2·5·10 × 10^n 으로 올린다. 0 이하·NaN 이면 1. */
export function niceMax(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  const step = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
  return step * p;
}

/**
 * n 개 라벨 중 최대 max 개만 고르게 보여 줄 인덱스. 첫 인덱스와 마지막 인덱스(n-1)는 항상 포함한다.
 * 마지막 간격이 보통 간격(step)보다 좁거나 개수가 max 에 닿으면 직전 눈금을 마지막 인덱스로 바꾼다(끝 라벨 겹침 방지).
 */
export function tickIndexes(n: number, max = 8): number[] {
  const all = Array.from({ length: n }, (_, i) => i);
  if (n <= max) return all;
  const step = Math.ceil(n / max);
  const picked = all.filter((i) => i % step === 0);
  const last = picked[picked.length - 1];
  if (last !== n - 1) {
    if (picked.length > 1 && (n - 1 - last < step || picked.length >= max)) picked[picked.length - 1] = n - 1;
    else picked.push(n - 1);
  }
  return picked;
}

interface Geometry { x: (i: number) => number; y: (v: number) => number; band: number }
interface FrameProps extends ChartProps { kind: 'line' | 'bar'; draw: (g: Geometry, points: readonly ChartPoint[]) => ReactNode }

function ChartFrame({ title, desc, data, width = 600, height = 220, format, tableFormat, kind, draw }: FrameProps) {
  const { t, lang } = useI18n();
  const id = useId();
  const points = data.filter((d) => Number.isFinite(d.value));
  if (points.length === 0) return <EmptyState title={title} />;
  const max = niceMax(Math.max(0, ...points.map((d) => d.value)));
  const full = (v: number) => v.toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-US', { maximumFractionDigits: max < 1 ? 2 : 1 });
  const fmt = format ?? full;
  const cellFmt = tableFormat ?? full;
  const innerW = width - PAD.left - PAD.right;
  const y = scaleLinear([0, max], [height - PAD.bottom, PAD.top]);
  const band = innerW / points.length;
  const x =
    kind === 'bar'
      ? (i: number) => PAD.left + band * (i + 0.5)
      : (i: number) => PAD.left + (points.length === 1 ? innerW / 2 : (innerW * i) / (points.length - 1));
  const ticks = [0, max / 2, max];
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}>
        <title id={`${id}-t`}>{title}</title>
        <desc id={`${id}-d`}>{desc ?? t('demoKit.chart.desc', { count: points.length })}</desc>
        {ticks.map((v) => (
          <g key={v}>
            <line className="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
            <text className="chart-axis" x={PAD.left - 6} y={y(v) + 4} textAnchor="end">
              {fmt(v)}
            </text>
          </g>
        ))}
        {draw({ x, y: (v) => y(Math.max(0, v)), band }, points)}
        {tickIndexes(points.length).map((i) => (
          <text key={i} className="chart-axis" x={x(i)} y={height - 10} textAnchor={kind === 'line' && points.length > 1 && i === points.length - 1 ? 'end' : 'middle'}>
            {points[i].label}
          </text>
        ))}
      </svg>
      <figcaption className="chart-caption">{title}</figcaption>
      <details className="chart-data">
        <summary>{t('demoKit.chart.showData')}</summary>
        <table>
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              <th scope="col">{t('demoKit.chart.label')}</th>
              <th scope="col">{t('demoKit.chart.value')}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((d, i) => (
              <tr key={i}>
                <th scope="row">{d.label}</th>
                <td>{cellFmt(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export function LineChart(props: ChartProps) {
  return (
    <ChartFrame
      {...props}
      kind="line"
      draw={({ x, y }, points) => (
        <>
          <path className="chart-line" d={points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ')} />
          {points.length <= 60 && points.map((p, i) => <circle key={i} className="chart-dot" cx={x(i)} cy={y(p.value)} r={3} />)}
        </>
      )}
    />
  );
}

export function BarChart(props: ChartProps) {
  return (
    <ChartFrame
      {...props}
      kind="bar"
      draw={({ x, y, band }, points) => (
        <>
          {points.map((p, i) => {
            const w = band * 0.6;
            const top = y(p.value);
            return <rect key={i} className="chart-bar" x={x(i) - w / 2} y={top} width={w} height={Math.max(0, y(0) - top)} rx={3} />;
          })}
        </>
      )}
    />
  );
}
