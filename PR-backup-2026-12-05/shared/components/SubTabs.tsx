import { useRef, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';

export interface TabItem { id: string; label: string; to: string }

/** 주소와 연결된 ARIA 탭. 화살표·Home·End 로 이동하면 주소도 바뀐다(뒤로 가기 가능). */
export function SubTabs({ items, current, label, panelId }: { items: TabItem[]; current: string; label: string; panelId: string }) {
  const navigate = useNavigate();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (i: number) => {
    const n = (i + items.length) % items.length;
    navigate(items[n].to);
    refs.current[n]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const target = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 } as Record<string, number>)[e.key];
    if (target === undefined) return;
    e.preventDefault();
    go(target);
  };
  return (
    <div role="tablist" aria-label={label} className="subtabs">
      {items.map((it, i) => {
        const selected = it.id === current;
        return (
          <button
            key={it.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${it.id}`}
            className="chip"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => navigate(it.to)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
