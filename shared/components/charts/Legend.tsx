import { useI18n } from '@shared/i18n/I18nProvider';
import { SERIES_COLORS } from '../StackedBarChart';

export interface LegendItem {
  key: string;
  label: string;
  /** 색 순번. 없으면 목록 순서. */
  index?: number;
}

/** 계열 색 클래스. 6색을 넘으면 같은 색을 다시 쓰고 점선으로 구분한다. */
export const seriesClass = (i: number): string => `chart-s${i % SERIES_COLORS}${i >= SERIES_COLORS ? ' chart-dashed' : ''}`;

/** 숨김 집합에서 key 를 넣거나 뺀다. 보이는 계열이 하나뿐이면 그것은 숨기지 않는다. */
export function toggleSeries(hidden: ReadonlySet<string>, key: string, all: readonly string[]): Set<string> {
  const next = new Set(hidden);
  if (next.has(key)) next.delete(key);
  else if (all.filter((k) => !next.has(k)).length > 1) next.add(key);
  return next;
}

export interface LegendProps {
  items: readonly LegendItem[];
  hidden?: ReadonlySet<string>;
  /** 있으면 항목이 토글 단추가 된다. */
  onToggle?: (key: string) => void;
}

const EMPTY: ReadonlySet<string> = new Set();

export function Legend({ items, hidden = EMPTY, onToggle }: LegendProps) {
  const { t } = useI18n();
  const visible = items.filter((it) => !hidden.has(it.key)).length;
  return (
    <ul className="chart-legend" aria-label={t('demoKit.chart.legend')}>
      {items.map((it, i) => {
        const on = !hidden.has(it.key);
        const last = on && visible === 1;
        return (
          <li key={it.key} className={seriesClass(it.index ?? i)}>
            {onToggle ? (
              <button
                type="button"
                className="chart-legend-btn"
                aria-pressed={on}
                aria-disabled={last || undefined}
                onClick={() => {
                  if (!last) onToggle(it.key);
                }}
              >
                <span className="chart-swatch" aria-hidden="true" />
                {it.label}
              </button>
            ) : (
              <>
                <span className="chart-swatch" aria-hidden="true" />
                {it.label}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
