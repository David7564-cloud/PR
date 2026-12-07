import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { usePopoverPosition } from './usePopoverPosition';

export interface BadgeOption { value: string; label: string }
export interface BadgeMenuProps {
  field: string;
  title: string;
  display: ReactNode;
  className?: string;
  options: readonly BadgeOption[];
  /** 지금 값. 하나만 고르는 값은 [값] 또는 []. */
  value: readonly string[];
  multiple?: boolean;
  /** 접근 이름에 넣을 지금 값 글자. 없으면 고른 선택지 이름(빈 값이면 '비어 있음'). */
  now?: string;
  onChange: (next: string[]) => void;
}

/**
 * 배지를 누르면 여는 선택 메뉴. 하나 고르기는 고르면 닫히고, 여러 개 고르기는 열린 채로 켜고 끈다.
 * 여러 개 고르기는 메뉴가 열린 동안 자체 초안을 두고 초안에서 켜고 끈다(부모 값이 늦게 바뀌어도 연달아 누른 선택이 쌓인다). 닫혀 있을 때는 부모 값을 따른다.
 */
export function BadgeMenu({ field, title, display, className, options, value, multiple = false, now, onChange }: BadgeMenuProps) {
  const { t } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [draft, setDraft] = useState<readonly string[]>(value);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const menu = useRef<HTMLDivElement>(null);
  // 메뉴 이름은 필드·제목만, 배지 버튼 이름에는 보이는 값도 넣는다(WCAG 2.5.3 보이는 글자가 이름에 들어감).
  const label = t('launchCalendar.badge.change', { field, title });
  // 선택지 순서로 이름을 모으고, 선택지에 없는 값은 그대로 뒤에 붙인다.
  const picked = [...options.filter((o) => o.value !== '' && value.includes(o.value)).map((o) => o.label), ...value.filter((v) => v !== '' && !options.some((o) => o.value === v))];
  const buttonLabel = t('launchCalendar.badge.changeNow', { field, title, value: now ?? (picked.length > 0 ? picked.join(', ') : t('launchCalendar.emptyValue')) });
  // 표 감싸개·스크롤 영역에 잘리지 않게 화면 기준으로 둔다.
  const menuStyle = usePopoverPosition(button, menu, open);

  useEffect(() => {
    if (open) items.current[active]?.focus();
  }, [open, active]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const shown = open ? draft : value;
  const openAt = (i: number) => {
    setDraft(value);
    setActive(Math.max(0, Math.min(i, options.length - 1)));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const pick = (v: string) => {
    if (multiple) {
      const set = new Set(draft);
      if (set.has(v)) set.delete(v);
      else set.add(v);
      const next = options.map((o) => o.value).filter((x) => set.has(x));
      setDraft(next);
      onChange(next);
      return;
    }
    if (value[0] !== v) onChange([v]);
    close();
  };
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = options.length - 1;
    if (e.key === 'ArrowDown') setActive((i) => (i >= last ? 0 : i + 1));
    else if (e.key === 'ArrowUp') setActive((i) => (i <= 0 ? last : i - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(last);
    else if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') setOpen(false);
    else return;
    if (e.key !== 'Tab') e.preventDefault();
  };
  const current = options.findIndex((o) => value.includes(o.value));

  return (
    <span className="lc-badge-menu" ref={root}>
      <button
        ref={button}
        type="button"
        className={`lc-badge-btn${className ? ` ${className}` : ''}`}
        aria-label={buttonLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        onClick={() => (open ? setOpen(false) : openAt(current))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            openAt(e.key === 'ArrowDown' ? 0 : options.length - 1);
          }
        }}
      >
        {display}
      </button>
      {open && (
        <div ref={menu} id={`${id}-menu`} role="menu" aria-label={label} className="lc-menu panel" style={menuStyle} onKeyDown={onMenuKey}>
          {options.map((o, i) => (
            <button
              key={o.value}
              ref={(el) => {
                items.current[i] = el;
              }}
              type="button"
              role={multiple ? 'menuitemcheckbox' : 'menuitemradio'}
              aria-checked={shown.includes(o.value)}
              tabIndex={i === active ? 0 : -1}
              className="lc-menu-item"
              onClick={() => pick(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
