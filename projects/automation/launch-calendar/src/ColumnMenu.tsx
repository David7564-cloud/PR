import { useEffect, useId, useRef, useState } from 'react';
import { MultiSelect, type MultiOption } from '@shared/components/MultiSelect';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { SortDir } from './listModel';
import { usePopoverPosition } from './usePopoverPosition';

export interface ColumnMenuProps {
  /** 열 이름. */
  label: string;
  sortDir: SortDir | null;
  onSort: (dir: SortDir) => void;
  /** 값 체크 필터. 없으면 정렬만 보인다. */
  filter?: { options: readonly MultiOption[]; value: readonly string[]; onChange: (next: string[]) => void };
}

/** 열 머리 메뉴: 정렬 두 개 + 값 체크 필터. Esc·바깥 누르기·포커스가 메뉴와 버튼 밖으로 나가면 닫는다. */
export function ColumnMenu({ label, sortDir, onSort, filter }: ColumnMenuProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const groupId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const menuLabel = t('launchCalendar.columns.menu', { column: label });
  const filtered = (filter?.value.length ?? 0) > 0;
  // 표 감싸개·스크롤 영역에 잘리지 않게 화면 기준으로 둔다.
  const panelStyle = usePopoverPosition(button, panel, open);

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('button')?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const sort = (dir: SortDir) => {
    onSort(dir);
    close();
  };
  return (
    <div
      className="lc-colmenu"
      ref={root}
      onBlur={(e) => {
        // 포커스가 메뉴·버튼 밖의 요소로 옮겨 갈 때만 닫는다(바깥 빈 곳 누르기는 mousedown 이 맡는다).
        const to = e.relatedTarget as Node | null;
        if (open && to && !root.current?.contains(to)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={`lc-colmenu-btn${filtered || sortDir ? ' is-active' : ''}`}
        aria-label={menuLabel}
        aria-expanded={open}
        aria-controls={open ? groupId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true">{sortDir === 'asc' ? '▲' : sortDir === 'desc' ? '▼' : '▾'}</span>
      </button>
      {open && (
        <div
          ref={panel}
          id={groupId}
          className="lc-colmenu-panel panel"
          style={panelStyle}
          role="group"
          aria-label={menuLabel}
          onKeyDown={(e) => {
            // 다중 선택이 열린 목록을 닫으려고 Esc 를 썼다면(preventDefault) 메뉴는 그대로 둔다.
            if (e.key === 'Escape' && !e.defaultPrevented) {
              e.preventDefault();
              e.stopPropagation();
              close();
            }
          }}
        >
          <button type="button" className="btn btn-ghost" aria-pressed={sortDir === 'asc'} onClick={() => sort('asc')}>
            {t('launchCalendar.columns.sortAsc')}
          </button>
          <button type="button" className="btn btn-ghost" aria-pressed={sortDir === 'desc'} onClick={() => sort('desc')}>
            {t('launchCalendar.columns.sortDesc')}
          </button>
          {filter && (
            <MultiSelect label={t('launchCalendar.columns.filter', { column: label })} options={filter.options} value={filter.value} onChange={filter.onChange} />
          )}
        </div>
      )}
    </div>
  );
}
