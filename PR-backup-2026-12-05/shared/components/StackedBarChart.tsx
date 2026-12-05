import { useId } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { niceMax, scaleLinear, tickIndexes } from './charts';
import { EmptyState } from './StatusViews';

/**
 * 의존성 없는 SVG 누적 막대 차트. mode='share' 는 구간마다 합을 100% 로 맞춘 비중, 'stack' 은 값을 그대로 쌓는다.
 * 계열 색은 기존 토큰만 쓴다(.chart-s0~5 → --accent·--ok·--warn·--muted·--accent-text·--danger). 범례와 데이터 표 대체를 항상 함께 낸다.
 */
export interface StackSeries { key: string; label: string; values: readonly number[] }
export interface StackedBarChartProps {
  title: string;
  /** 스크린리더용 설명(차트가 무엇을 보여 주는지). 공용 사전에 의존하지 않도록 호출하는 쪽이 넘긴다. */
  desc: string;
  categories: readonly string[];
  series: readonly StackSeries[];
  mode?: 'stack' | 'share';
  width?: number;
  height?: number;
  /** 축·표 값 형식. 기본: share 는 백분율, stack 은 천 단위 구분. */
  format?: (v: number) => string;
}
export interface Segment { key: string; start: number; end: number }

export const SERIES_COLORS = 6;
const PAD = { top: 12, right: 12, bottom: 30, left: 52 };

/** i 번째 구간의 계열별 [start, end). share 모드는 0~1 비율, 합이 0 이면 모두 높이 0. */
export function stackColumn(series: readonly StackSeries[], i: number, mode: 'stack' | 'share'): Segment[] {
  const values = series.map((s) => Math.max(0, s.values[i] ?? 0));
  const total = values.reduce((a, b) => a + b, 0);
  const scale = mode === 'share' ? (total > 0 ? 1 / total : 0) : 1;
  let acc = 0;
  return series.map((s, k) => {
    const start = acc;
    acc += values[k] * scale;
    return { key: s.key, start, end: acc };
  });
}

export function StackedBarChart({ title, desc, categories, series, mode = 'stack', width = 600, height = 240, format }: StackedBarChartProps) {
  const { t, lang } = useI18n();
  const id = useId();
  if (categories.length === 0 || series.length === 0) return <EmptyState title={title} />;
  const fmt =
    format ??
    (mode === 'share'
      ? (v: number) => `${(v * 100).toFixed(1)}%`
      : (v: number) => v.toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-US', { maximumFractionDigits: 1 }));
  /** 세로 축 라벨: share 는 정수 백분율(좁은 화면에서 왼쪽 여백 안에 들어가게), stack 은 값 형식. */
  const axisFmt = mode === 'share' && !format ? (v: number) => `${Math.round(v * 100)}%` : fmt;
  const columns = categories.map((_, i) => stackColumn(series, i, mode));
  const max = mode === 'share' ? 1 : niceMax(Math.max(0, ...columns.map((c) => c[c.length - 1]?.end ?? 0)));
  const y = scaleLinear([0, max], [height - PAD.bottom, PAD.top]);
  const band = (width - PAD.left - PAD.right) / categories.length;
  const barW = band * 0.6;
  const x = (i: number) => PAD.left + band * (i + 0.5);
  const amount = (v: number) => v.toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-US', { maximumFractionDigits: 1 });
  /** 데이터 표 칸: stack 은 값, share 는 원래 값과 비중을 함께(비중만으로는 크기를 알 수 없으므로). */
  const cell = (k: number, i: number) => {
    const seg = columns[i][k];
    if (mode !== 'share') return fmt(seg.end - seg.start);
    return `${amount(Math.max(0, series[k].values[i] ?? 0))} (${fmt(seg.end - seg.start)})`;
  };
  return (
    <figure className="chart chart-stacked">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}>
        <title id={`${id}-t`}>{title}</title>
        <desc id={`${id}-d`}>{desc}</desc>
        {[0, max / 2, max].map((v) => (
          <g key={v}>
            <line className="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
            <text className="chart-axis" x={PAD.left - 6} y={y(v) + 4} textAnchor="end">
              {axisFmt(v)}
            </text>
          </g>
        ))}
        {columns.map((segments, i) =>
          segments.map((seg, k) => (
            <rect
              key={`${i}-${seg.key}`}
              className={`chart-seg chart-s${k % SERIES_COLORS}`}
              x={x(i) - barW / 2}
              y={y(seg.end)}
              width={barW}
              height={Math.max(0, y(seg.start) - y(seg.end))}
            />
          )),
        )}
        {tickIndexes(categories.length).map((i) => (
          <text key={i} className="chart-axis" x={x(i)} y={height - 10} textAnchor="middle">
            {categories[i]}
          </text>
        ))}
      </svg>
      <ul className="chart-legend">
        {series.map((s, k) => (
          <li key={s.key}>
            <span className={`chart-swatch chart-s${k % SERIES_COLORS}`} aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ul>
      <figcaption className="chart-caption">{title}</figcaption>
      <details className="chart-data">
        <summary>{t('demoKit.chart.showData')}</summary>
        <table>
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              <th scope="col">{t('demoKit.chart.label')}</th>
              {series.map((s) => (
                <th key={s.key} scope="col">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {categories.map((c, i) => (
              <tr key={i}>
                <th scope="row">{c}</th>
                {series.map((s, k) => (
                  <td key={s.key}>{cell(k, i)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
