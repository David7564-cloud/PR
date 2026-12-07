import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';

export interface MultiOption { value: string; label: string }
export interface MultiSelectProps {
  label: string;
  options: readonly MultiOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
}

/** 값이 있으면 빼고 없으면 넣는다. 결과는 선택지 순서를 따른다. */
export function toggleValue(value: readonly string[], v: string, options: readonly MultiOption[]): string[] {
  const set = new Set(value);
  if (set.has(v)) set.delete(v);
  else set.add(v);
  return options.map((o) => o.value).filter((x) => set.has(x));
}

/** 검색어(앞뒤 공백·대소문자 무시)가 라벨이나 값에 들어 있는 선택지. */
export function filterOptions(options: readonly MultiOption[], query: string): MultiOption[] {
  const q = query.trim().toLowerCase();
  return q === '' ? [...options] : options.filter((o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q));
}

/**
 * 검색되는 다중 선택. 입력칸이 combobox, 목록이 listbox(aria-multiselectable)다.
 * 아래 화살표로 열고 위아래로 옮기며 Enter 로 고르고 Esc 로 닫는다. 고른 요약은 자리표시와 읽기용 설명에 함께 둔다.
 */
export function MultiSelect({ label, options, value, onChange }: MultiSelectProps) {
  const { t } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => filterOptions(options, query), [options, query]);
  const selected = new Set(value);
  const current = shown.length === 0 ? -1 : Math.min(active, shown.length - 1);
  const summary =
    value.length === 0
      ? t('demoKit.multiSelect.all')
      : value.length === 1
        ? (options.find((o) => o.value === value[0])?.label ?? value[0])
        : t('demoKit.multiSelect.selected', { count: value.length });
  const optId = (i: number) => `${id}-opt-${i}`;
  useEffect(() => {
    if (open && current >= 0) document.getElementById(`${id}-opt-${current}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, current, id]);
  const toggle = (v: string) => onChange(toggleValue(value, v, options));
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  // 지우면 버튼이 사라지므로 포커스를 입력칸으로 옮긴다(문서 본문으로 빠지지 않게). 목록은 열지 않는다.
  const clear = () => {
    onChange([]);
    inputRef.current?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
      } else setActive((i) => Math.min(i + 1, Math.max(0, shown.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
      } else setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && open && current >= 0) {
      e.preventDefault();
      toggle(shown[current].value);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      close();
    }
  };
  return (
    <div className="ms">
      <label htmlFor={`${id}-input`}>{label}</label>
      <div className="ms-box">
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && current >= 0 ? optId(current) : undefined}
          aria-describedby={`${id}-sum`}
          placeholder={summary}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onClick={() => setOpen(true)}
          onBlur={close}
          onKeyDown={onKey}
        />
        {value.length > 0 && (
          <button type="button" className="ms-clear" aria-label={t('demoKit.multiSelect.clear', { label })} onClick={clear}>
            ×
          </button>
        )}
      </div>
      <span id={`${id}-sum`} className="sr-only">
        {summary}
      </span>
      <ul id={`${id}-list`} role="listbox" aria-multiselectable="true" aria-label={label} className="ms-list" hidden={!open}>
        {shown.length === 0 ? (
          <li className="ms-empty" role="presentation">
            {t('demoKit.multiSelect.empty')}
          </li>
        ) : (
          shown.map((o, i) => (
            <li
              key={o.value}
              id={optId(i)}
              role="option"
              aria-selected={selected.has(o.value)}
              className={i === current ? 'ms-opt ms-active' : 'ms-opt'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggle(o.value)}
            >
              <span className="ms-check" aria-hidden="true" />
              {o.label}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
