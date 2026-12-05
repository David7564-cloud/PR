import { useI18n } from '@shared/i18n/I18nProvider';
import type { FilterState } from '@shared/registry/filter';
import type { Category, FocusArea, ProjectType } from '@shared/registry/schema';

export interface FilterBarProps {
  categories: Category[];
  value: FilterState;
  onChange: (v: FilterState) => void;
  /** 주면 상태(유형) 선택을 보인다. 유형이 하나뿐이면 숨긴다. */
  types?: ProjectType[];
  /** 주면 기술 선택을 보인다. */
  stacks?: string[];
  /** 주면 카테고리 칩 대신 업무 영역 칩. */
  focusAreas?: FocusArea[];
}

export function FilterBar({ categories, value, onChange, types, stacks, focusAreas }: FilterBarProps) {
  const { t } = useI18n();
  const chips: (Category | 'all')[] = ['all', ...categories];
  const chipGroup = focusAreas
    ? (['all', ...focusAreas] as const).map((a) => (
        <button key={a} className="chip" aria-pressed={(value.focus ?? 'all') === a} onClick={() => onChange({ ...value, focus: a })}>
          {a === 'all' ? t('common.all') : t(`focus.${a}`)}
        </button>
      ))
    : chips.map((c) => (
        <button key={c} className="chip" aria-pressed={value.category === c} onClick={() => onChange({ ...value, category: c })}>
          {c === 'all' ? t('common.all') : t(`categories.${c}`)}
        </button>
      ));
  return (
    <div className="filterbar" role="group" aria-label={focusAreas ? t('projects.focusLabel') : t('projects.filterLabel')}>
      {chipGroup}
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
