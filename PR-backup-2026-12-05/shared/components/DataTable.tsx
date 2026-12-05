import { useState, type ReactNode } from 'react';
import { EmptyState } from './StatusViews';

export type SortDir = 'asc' | 'desc';
export interface SortState { key: string; dir: SortDir }
export interface Column<T> {
  key: string;
  header: string;
  /** 없으면 sortValue 를 글자로 보여 준다. */
  render?: (row: T) => ReactNode;
  /** 있으면 정렬 가능한 열이 된다. */
  sortValue?: (row: T) => string | number;
  align?: 'left' | 'right';
}
export interface DataTableProps<T> {
  caption: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  initialSort?: SortState;
  empty?: ReactNode;
}

const collator = new Intl.Collator(['ko', 'en'], { numeric: true, sensitivity: 'base' });

const isNaNValue = (v: string | number) => typeof v === 'number' && Number.isNaN(v);

/** 정렬 상태대로 새 배열을 돌려준다. 정렬할 수 없는 열이면 원래 순서. NaN 은 방향과 관계없이 맨 뒤. */
export function sortRows<T>(rows: readonly T[], columns: readonly Column<T>[], sort: SortState | null): T[] {
  const get = sort ? columns.find((c) => c.key === sort.key)?.sortValue : undefined;
  if (!sort || !get) return [...rows];
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    const nx = isNaNValue(x);
    const ny = isNaNValue(y);
    if (nx || ny) return nx === ny ? 0 : nx ? 1 : -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
    return c * sign;
  });
}

export function DataTable<T>({ caption, columns, rows, rowKey, initialSort, empty }: DataTableProps<T>) {
  const [sort, setSort] = useState<SortState | null>(initialSort ?? null);
  if (rows.length === 0) {
    return (
      <div className="table-empty">
        <p className="table-caption">{caption}</p>
        {empty ?? <EmptyState />}
      </div>
    );
  }
  const sorted = sortRows(rows, columns, sort);
  const toggle = (key: string) =>
    setSort((s) => (s?.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  // aria-sort 는 현재 정렬 중인 열에만 둔다(다른 열에 'none' 을 두면 스크린리더가 매번 읽는다).
  const ariaSort = (key: string) => (sort?.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined);
  const icon = (key: string) => (sort?.key === key ? (sort.dir === 'asc' ? '▲' : '▼') : '↕');
  return (
    <div className="table-wrap" role="region" aria-label={caption} tabIndex={0}>
      <table className="data-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.align === 'right' ? 'num' : undefined} aria-sort={c.sortValue ? ariaSort(c.key) : undefined}>
                {c.sortValue ? (
                  <button type="button" className="th-sort" onClick={() => toggle(c.key)}>
                    {c.header}
                    <span aria-hidden="true">{icon(c.key)}</span>
                  </button>
                ) : (
                  c.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => (
                <td key={c.key} className={c.align === 'right' ? 'num' : undefined}>
                  {c.render ? c.render(row) : String(c.sortValue?.(row) ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
