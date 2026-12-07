import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';

export type InlineEditor = 'text' | 'number' | 'date' | 'select';
export interface InlineCellProps {
  /** 열 이름(접근 이름에 쓴다). */
  field: string;
  /** 카드 제목(접근 이름에 쓴다). */
  title: string;
  display: ReactNode;
  value: string;
  editor: InlineEditor;
  options?: readonly { value: string; label: string }[];
  /** 저장. false 를 돌려주면(실패) 입력칸을 남긴다. */
  onSave: (value: string) => Promise<boolean>;
}

/** 닫힌 select 에서 값을 한 칸씩 바꾸는 키. Windows 브라우저는 이 키만으로도 change 를 낸다. */
const NAV_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

/**
 * 리스트 칸 바로 고치기. Enter·포커스 이탈은 저장, Esc 는 취소.
 * Enter·Esc(와 목록에서 고르기)로 닫으면 포커스가 칸 버튼으로 돌아오고, 포커스 이탈로 닫으면 포커스를 옮기지 않는다.
 * 선택형은 목록에서 고르면 바로 저장하고, 닫힌 목록에서 화살표 키 등으로 바뀐 값은 초안으로 두었다가 Enter·포커스 이탈에서 저장한다.
 * 숫자형은 읽을 수 없는 값이면 저장하지 않고 입력칸을 남긴다. 저장이 실패하면 포커스를 입력칸에 다시 둔다.
 * 저장 중에는 disabled 대신 aria-disabled 와 코드 막기로 잠근다(포커스가 입력칸에 남는다). 선택형은 그사이 고른 값을 버리고,
 * 글·숫자·날짜 칸은 readOnly 로 입력을 막는다. 두 번째 Enter·포커스 이탈은 저장을 다시 보내지 않는다.
 */
export function InlineCell({ field, title, display, value, editor, options = [], onSave }: InlineCellProps) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const saving = useRef(false);
  const refocus = useRef(false);
  const refocusEditor = useRef(false);
  const navKey = useRef(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const editorRef = useRef<HTMLInputElement & HTMLSelectElement>(null);
  // 입력칸 이름은 필드·제목만(값은 입력칸 자체가 알린다), 칸 버튼 이름에는 보이는 값도 넣는다(WCAG 2.5.3).
  const label = t('launchCalendar.cell.edit', { field, title });
  const nowText = value === '' ? t('launchCalendar.emptyValue') : editor === 'select' ? (options.find((o) => o.value === value)?.label ?? value) : value;
  const buttonLabel = t('launchCalendar.cell.editNow', { field, title, value: nowText });

  useEffect(() => {
    if (!editing && refocus.current) {
      refocus.current = false;
      // 그 사이 사용자가 다른 곳으로 포커스를 옮겼으면 가져오지 않는다.
      const active = document.activeElement;
      if (!active || active === document.body) buttonRef.current?.focus();
    }
  }, [editing]);
  useEffect(() => {
    if (editing && !busy && refocusEditor.current) {
      refocusEditor.current = false;
      editorRef.current?.focus();
    }
  }, [editing, busy]);

  const close = (focusButton: boolean) => {
    refocus.current = focusButton;
    setInvalid(false);
    setEditing(false);
  };
  const unreadable = (raw: string): boolean => {
    if (editor !== 'number') return false;
    if (editorRef.current?.validity?.badInput) return true;
    return raw !== '' && !Number.isFinite(Number(raw));
  };
  const commit = async (raw: string, focusButton: boolean) => {
    if (saving.current) return;
    if (unreadable(raw)) {
      setInvalid(true);
      return;
    }
    const next = raw.trim();
    if (next === value) {
      close(focusButton);
      return;
    }
    saving.current = true;
    setBusy(true);
    const saved = await onSave(next);
    saving.current = false;
    setBusy(false);
    if (saved) close(focusButton);
    else refocusEditor.current = true;
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    navKey.current = NAV_KEYS.has(e.key);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (!saving.current) close(true);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void commit(draft, true);
    }
  };

  if (!editing) {
    return (
      <button
        ref={buttonRef}
        type="button"
        className="lc-cell-btn"
        aria-label={buttonLabel}
        onClick={() => {
          setDraft(value);
          navKey.current = false;
          setEditing(true);
        }}
      >
        {display}
      </button>
    );
  }
  if (editor === 'select') {
    return (
      <select
        ref={editorRef}
        className="lc-cell-input"
        aria-label={label}
        autoFocus
        aria-disabled={busy || undefined}
        value={draft}
        onChange={(e) => {
          // 저장 중에는 disabled 대신 aria-disabled 로 잠근다(포커스가 목록에 남는다). 그사이 고른 값은 버린다(value 가 초안으로 되돌린다).
          if (saving.current) {
            navKey.current = false;
            return;
          }
          const next = e.target.value;
          const fromKey = navKey.current;
          navKey.current = false;
          setDraft(next);
          if (!fromKey) void commit(next, true);
        }}
        onBlur={() => void commit(draft, false)}
        onKeyDown={onKey}
      >
        <option value="">{t('launchCalendar.none')}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      ref={editorRef}
      className="lc-cell-input"
      aria-label={label}
      aria-invalid={invalid || undefined}
      autoFocus
      aria-disabled={busy || undefined}
      readOnly={busy}
      type={editor}
      value={draft}
      onChange={(e) => {
        if (saving.current) return;
        setInvalid(false);
        setDraft(e.target.value);
      }}
      onKeyDown={onKey}
      onBlur={() => void commit(draft, false)}
    />
  );
}
