import { useId, useState } from 'react';

export interface TocItem { id: string; label: string }

/** 상세 목차. 데스크톱은 항상 보이고(CSS), 모바일은 버튼으로 펼친다. 해시 라우터와 충돌하지 않게 앵커 대신 버튼. */
export function SectionToc({ items, label, onSelect }: { items: TocItem[]; label: string; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <nav aria-label={label} className={open ? 'section-toc open' : 'section-toc'}>
      <button type="button" className="btn btn-ghost toc-toggle" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      <ol id={listId}>
        {items.map((it) => (
          <li key={it.id}>
            <button
              type="button"
              className="toc-link"
              onClick={() => {
                onSelect(it.id);
                setOpen(false);
              }}
            >
              {it.label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
