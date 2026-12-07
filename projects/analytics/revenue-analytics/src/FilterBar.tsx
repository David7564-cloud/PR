import { DateRange, type DatePreset } from '@shared/components/DateRange';
import { MultiSelect, type MultiOption } from '@shared/components/MultiSelect';
import { useI18n } from '@shared/i18n/I18nProvider';
import { presetRange } from '../aggregate';
import { DIMENSIONS, PRESETS, UNITS, type Catalog, type Dimension, type RangeKey } from '../domain';
import { useLabels } from './labels';
import { contentOptionsFor, RESET_VIEW, type Analysis, type ViewState } from './useFilters';

export interface FilterBarProps {
  catalog: Catalog;
  view: ViewState;
  analysis: Analysis;
  asOf: string;
  onChange: (patch: Partial<ViewState>) => void;
}

const unique = <T,>(xs: readonly T[]): T[] => [...new Set(xs)];

/**
 * 분석 탭 공통 조건: 기간(프리셋·직접), 다중 선택 6종, 집계 단위, 초기화. 모든 값은 주소에 저장된다.
 * 파트너·장르·국가·담당자를 바꾸면 콘텐츠 선택 중 조건 밖의 것은 함께 지운다.
 */
export function FilterBar({ catalog, view, analysis, asOf, onChange }: FilterBarProps) {
  const { t } = useI18n();
  const labels = useLabels();
  const presets: DatePreset[] = PRESETS.map((p) => ({ key: p, label: t(`revenueAnalytics.filterBar.presets.${p}`), range: presetRange(p, asOf, catalog.dataStart) }));
  const options: Record<Dimension, MultiOption[]> = {
    partners: catalog.partners.map((p) => ({ value: p.id, label: p.name })),
    contents: contentOptionsFor(catalog, analysis.selection, analysis.idx).map((c) => ({ value: c.id, label: c.name })),
    genres: unique(catalog.contents.map((c) => c.type)).map((g) => ({ value: g, label: labels.genre(g) })),
    countries: unique(catalog.partners.map((p) => p.country)).map((c) => ({ value: c, label: labels.country(c) })),
    channels: catalog.channels.map((c) => ({ value: c.id, label: labels.channel(c.id) })),
    managers: catalog.managers.map((m) => ({ value: m.id, label: m.name })),
  };
  const setDim = (dim: Dimension, next: string[]) => {
    const patch: Partial<ViewState> = {};
    patch[dim] = next;
    if (dim !== 'contents' && dim !== 'channels') {
      const ok = new Set(contentOptionsFor(catalog, { ...analysis.selection, [dim]: next }, analysis.idx).map((c) => c.id));
      patch.contents = analysis.selection.contents.filter((id) => ok.has(id));
    }
    onChange(patch);
  };
  return (
    <section className="ra-filterbar panel" aria-label={t('revenueAnalytics.filters.label')}>
      <DateRange
        value={analysis.range}
        min={catalog.dataStart}
        max={asOf}
        presets={presets}
        activePreset={view.range === 'custom' ? null : view.range}
        onChange={(next, preset) => onChange(preset ? { range: preset as RangeKey, from: '', to: '' } : { range: 'custom', from: next.from, to: next.to })}
      />
      <div className="ra-filter-dims">
        {DIMENSIONS.map((d) => (
          <MultiSelect key={d} label={t(`revenueAnalytics.filterBar.dims.${d}`)} options={options[d]} value={analysis.selection[d]} onChange={(next) => setDim(d, next)} />
        ))}
      </div>
      <div className="ra-filter-tail">
        <div role="group" aria-label={t('revenueAnalytics.filterBar.unit')} className="ra-units">
          {UNITS.map((u) => (
            <button key={u} type="button" className="chip" aria-pressed={view.unit === u} onClick={() => onChange({ unit: u })}>
              {t(`revenueAnalytics.filterBar.units.${u}`)}
            </button>
          ))}
        </div>
        <button type="button" className="btn" onClick={() => onChange(RESET_VIEW)}>
          {t('revenueAnalytics.filterBar.reset')}
        </button>
      </div>
    </section>
  );
}
