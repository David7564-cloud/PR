import { useI18n } from '@shared/i18n/I18nProvider';
import { EmptyState } from '../StatusViews';
import { ChartDataTable } from './ChartDataTable';
import { ChartSurface } from './ChartSurface';
import { arcMid, arcPath, donutSlices, shareOf, sliceAt } from './geometry';
import { Legend, seriesClass } from './Legend';
import { useChartWidth } from './useChartWidth';

export interface DonutDatum { key: string; label: string; value: number }
/** 안쪽 반지름 ÷ 바깥 반지름 */
export const RING = 0.6;

/** 0 보다 큰 항목만 남기고 12시부터 시계 방향으로 나눈다. */
export function donutLayout(data: readonly DonutDatum[], size: number) {
  const items = data.filter((d) => Number.isFinite(d.value) && d.value > 0);
  const arcs = donutSlices(items.map((d) => d.value));
  const shares = shareOf(items.map((d) => d.value));
  const r = size / 2 - 4;
  return {
    cx: size / 2,
    cy: size / 2,
    r,
    r0: r * RING,
    total: items.reduce((s, d) => s + d.value, 0),
    slices: items.map((d, i) => ({ ...d, start: arcs[i].start, end: arcs[i].end, share: shares[i] })),
  };
}

const pct = (s: number) => `${(s * 100).toFixed(1)}%`;

export interface DonutChartProps {
  title: string;
  desc: string;
  data: readonly DonutDatum[];
  full: (v: number) => string;
  /** 칸 폭을 잴 수 없을 때(측정 전·테스트 환경)의 한 변. 재면 칸 폭(CSS 상한 280px)을 한 변으로 다시 그린다. */
  size?: number;
}

export function DonutChart({ title, desc, data, full, size: fallbackSize = 200 }: DonutChartProps) {
  const { t } = useI18n();
  const [measure, size] = useChartWidth<HTMLElement>(fallbackSize);
  const L = donutLayout(data, size);
  if (L.slices.length === 0) return <EmptyState title={title} />;
  const mid = (L.r + L.r0) / 2;
  return (
    <figure ref={measure} className="chart chart-fluid chart-donut-wrap">
      <ChartSurface
        title={title}
        desc={desc}
        width={size}
        height={size}
        count={L.slices.length}
        positionOf={(i) => arcMid(L.cx, L.cy, mid, L.slices[i].start, L.slices[i].end)}
        indexAt={(x, y) => {
          const dx = x - L.cx;
          const dy = y - L.cy;
          const d = Math.hypot(dx, dy);
          if (d < L.r0 || d > L.r) return -1;
          const a = Math.atan2(dx, -dy);
          return sliceAt(a < 0 ? a + 2 * Math.PI : a, L.slices);
        }}
        describe={(i) => `${L.slices[i].label}, ${full(L.slices[i].value)}, ${pct(L.slices[i].share)}`}
        tip={(i) => (
          <>
            <b>{L.slices[i].label}</b>
            <div>{full(L.slices[i].value)}</div>
            <div>{`${t('demoKit.chart.share')} ${pct(L.slices[i].share)}`}</div>
          </>
        )}
      >
        {(active) => (
          <>
            {L.slices.map((s, i) => (
              <path key={s.key} className={`chart-sarc ${seriesClass(i)}${i === active ? ' chart-active' : ''}`} d={arcPath(L.cx, L.cy, L.r, L.r0, s.start, s.end)} />
            ))}
            <text className="chart-donut-label" x={L.cx} y={L.cy - 6} textAnchor="middle">
              {t('demoKit.chart.total')}
            </text>
            <text className="chart-donut-total" data-testid="donut-total" x={L.cx} y={L.cy + 14} textAnchor="middle">
              {full(L.total)}
            </text>
          </>
        )}
      </ChartSurface>
      <Legend items={L.slices.map((s, i) => ({ key: s.key, label: `${s.label} ${pct(s.share)}`, index: i }))} />
      <ChartDataTable
        title={title}
        columns={[t('demoKit.chart.label'), t('demoKit.chart.value'), t('demoKit.chart.share')]}
        rows={L.slices.map((s) => ({ key: s.key, label: s.label, cells: [full(s.value), pct(s.share)] }))}
      />
    </figure>
  );
}
