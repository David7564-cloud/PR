import { useI18n } from '@shared/i18n/I18nProvider';
import type { FilterState } from '@shared/registry/filter';
import type { Category, ProjectType } from '@shared/registry/schema';

export interface FilterBarProps {
  categories: Category[];
  value: FilterState;
  onChange: (v: FilterState) => void;
  /** 주면 상태(유형) 선택을 보인다. 유형이 하나뿐이면 숨긴다. */
  types?: ProjectType[];
  /** 주면 기술 선택을 보인다. */
  stacks?: string[];
}

export function FilterBar({ categories, value, onChange, types, stacks }: FilterBarProps) {
  const { t } = useI18n();
  const chips: (Category | 'all')[] = ['all', ...categories];
  return (
    <div className="filterbar" role="group" aria-label={t('projects.filterLabel')}>
      {chips.map((c) => (
        <button key={c} className="chip" aria-pressed={value.category === c} onClick={() => onChange({ ...value, category: c })}>
          {c === 'all' ? t('common.all') : t(`categories.${c}`)}
        </button>
      ))}
      {types && types.length > 1 && (
        <label className="field filter-select">
          {t('projects.typeLabel')}
          <select
            aria-label={t('projects.typeLabel')}
            value={value.type ?? 'all'}
            onChange={(e) => onChange({ ...value, type: e.target.value as ProjectType | 'all' })}
          >
            <option value="all">{t('common.all')}</option>
            {types.map((ty) => (
              <option key={ty} value={ty}>
                {t(`type.${ty}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      {stacks && stacks.length > 0 && (
        <label className="field filter-select">
          {t('projects.stackLabel')}
          <select aria-label={t('projects.stackLabel')} value={value.stack ?? ''} onChange={(e) => onChange({ ...value, stack: e.target.value })}>
            <option value="">{t('common.all')}</option>
            {stacks.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      )}
      <input
        type="search"
        aria-label={t('projects.searchLabel')}
        placeholder={t('projects.searchPlaceholder')}
        value={value.query}
        onChange={(e) => onChange({ ...value, query: e.target.value })}
      />
    </div>
  );
}
