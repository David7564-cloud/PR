import { useId, type KeyboardEvent, type Ref } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { KINDS } from '../domain';
import { CHIPS, type Chip } from '../rules';

export const PAGES = ['calendar', 'todo', 'sync', 'history', 'fields'] as const;
export type Page = (typeof PAGES)[number];
export const KIND_FILTERS = ['all', ...KINDS] as const;
export type KindFilter = (typeof KIND_FILTERS)[number];

export interface SidebarProps {
  page: Page;
  onPage: (page: Page) => void;
  kind: KindFilter;
  onKind: (kind: KindFilter) => void;
  chip: Chip;
  onChip: (chip: Chip) => void;
  /** 칩별 건수(종류·리스트 조건 반영, 칩 자신은 반영하지 않음). */
  counts: Record<Chip, number>;
  collapsed: boolean;
  onToggle: () => void;
  /** 접기·펼치기 버튼(좁은 화면에서 페이지를 골라 서랍이 닫힐 때 앱이 포커스를 둘 곳). */
  toggleRef?: Ref<HTMLButtonElement>;
  /** 좁은 화면의 서랍인지. 열린 서랍에서는 Esc 로 닫고(포커스는 접기 버튼), Tab 은 서랍 안에서 돈다. */
  drawer?: boolean;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 접이식 사이드바: 페이지, 종류, 캘린더 페이지의 빠른 조건 칩. 좁은 화면에서는 aside 자체가 서랍이고(CSS) 접기 버튼은 서랍 맨 위에 있다.
 * 어두운 막은 aside 밖에 둔다(서랍이 만드는 쌓임 맥락 안에 있으면 막이 서랍 내용을 덮는다).
 */
export function Sidebar({ page, onPage, kind, onKind, chip, onChip, counts, collapsed, onToggle, toggleRef, drawer = false }: SidebarProps) {
  const { t } = useI18n();
  const id = useId();
  const s = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.sidebar.${key}`, vars);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!drawer || collapsed) return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[hidden]'));
    const first = items[0];
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onToggle();
      // 접기 버튼은 서랍 맨 위에 있고 닫힌 뒤에도 남는다(펼치기 버튼).
      first?.focus();
    } else if (e.key === 'Tab' && items.length > 0) {
      const last = items[items.length - 1];
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    }
  };
  return (
    <>
      <aside className={`lc-sidebar${collapsed ? ' is-collapsed' : ' is-open'}`} onKeyDown={onKeyDown}>
        <button
          ref={toggleRef}
          type="button"
          className="btn btn-ghost lc-sidebar-toggle"
          aria-expanded={!collapsed}
          aria-controls={`${id}-body`}
          onClick={onToggle}
        >
          {collapsed ? s('expand') : s('collapse')}
        </button>
        <div id={`${id}-body`} className="lc-sidebar-body" hidden={collapsed}>
          <nav aria-label={s('nav')}>
            <div role="group" aria-label={s('pagesLabel')} className="lc-side-group">
              {PAGES.map((p) => (
                <button key={p} type="button" className="lc-side-link" aria-current={page === p ? 'page' : undefined} onClick={() => onPage(p)}>
                  {s(`pages.${p}`)}
                </button>
              ))}
            </div>
            <div role="group" aria-label={s('kindsLabel')} className="lc-side-group">
              {KIND_FILTERS.map((k) => (
                <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => onKind(k)}>
                  {s(`kinds.${k}`)}
                </button>
              ))}
            </div>
            {page === 'calendar' && (
              <div role="group" aria-label={s('chipsLabel')} className="lc-side-group">
                {CHIPS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="chip lc-side-chip"
                    aria-pressed={chip === c}
                    aria-label={s('chipName', { label: s(`chips.${c}`), count: counts[c] })}
                    onClick={() => onChip(c)}
                  >
                    <span>{s(`chips.${c}`)}</span> <span className="lc-chip-count">{counts[c]}</span>
                  </button>
                ))}
              </div>
            )}
          </nav>
        </div>
      </aside>
      {!collapsed && <div className="lc-sidebar-backdrop" aria-hidden="true" onClick={onToggle} />}
    </>
  );
}
