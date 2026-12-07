import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { DateRange } from '@shared/components/DateRange';
import { downloadCsv, toCsv } from '@shared/demo-kit/csv';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { BoardData, Card, CardPatch } from '../domain';
import { lateLevel } from '../rules';
import { DdayChip, FieldBadge, fieldOptions, isBadgeField, NewBadge, SourceBadge } from './Badges';
import { ColumnMenu } from './ColumnMenu';
import { ColumnSettings } from './ColumnSettings';
import { InlineCell, type InlineEditor } from './InlineCell';
import { useLabels } from './labels';
import {
  activeFilterCount, cellText, csvColumns, defaultColumns, displayText, EMPTY, isFilterable, MAX_WIDTH, MIN_WIDTH, NO_FILTERS, periodBounds,
  periodPresets, resizeColumn, sanitizeColumns, sortCards, valueOptions, WIDTH_STEP, type ColumnPref, type ListFilters, type SortState,
} from './listModel';
import { usePref } from './prefs';

export type BulkBody = { patch: CardPatch } | { remove: true };
export interface ListViewProps {
  /** 앱이 거른 카드(종류 → 리스트 조건 → 사이드바 칩). */
  cards: readonly Card[];
  /** 종류만 거른 카드. 값 체크 필터의 값 목록을 만든다. */
  scope: readonly Card[];
  board: BoardData;
  filters: ListFilters;
  onFilters: (next: ListFilters) => void;
  onOpen: (card: Card) => void;
  /** 성공하면 true. */
  onPatch: (card: Card, patch: CardPatch) => Promise<boolean>;
  onBulk: (ids: string[], body: BulkBody) => Promise<boolean>;
}

interface Editor { type: InlineEditor; options?: { value: string; label: string }[]; patch: (v: string) => CardPatch }
const CHECK_COL = 44;

export function ListView({ cards, scope, board, filters, onFilters, onOpen, onPatch, onBulk }: ListViewProps) {
  const { t } = useI18n();
  const labels = useLabels();
  const { today, fields, managers } = board;
  const sanitize = useCallback((raw: unknown) => sanitizeColumns(raw, fields), [fields]);
  const [columns, setColumns] = usePref('list-columns', sanitize);
  const [sort, setSort] = useState<SortState | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  // 담당 일괄 변경: null 은 아직 고르지 않음, '' 는 담당 비우기.
  const [bulkOwner, setBulkOwner] = useState<string | null>(null);
  // 일괄 작업 중 표시. 버튼은 disabled 대신 aria-disabled 로 두어 포커스를 잃지 않고, 두 번 보내기는 이 값으로 막는다.
  const [bulkBusy, setBulkBusy] = useState(false);
  const bulkBusyRef = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drag, setDrag] = useState<{ key: string; width: number } | null>(null);
  const [preset, setPreset] = useState<string | null>(null);
  const allRef = useRef<HTMLInputElement>(null);
  // 표가 감싸개보다 넓어 오른쪽에 더 볼 열이 있으면 오른쪽 끝에 그림자를 보인다(가로 스크롤이 있다는 표시).
  const wrapRef = useRef<HTMLDivElement>(null);
  const [moreRight, setMoreRight] = useState(false);
  const measure = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    setMoreRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);

  const rows = useMemo(() => sortCards(cards, sort, today, fields), [cards, sort, today, fields]);
  const visible = columns.filter((c) => c.visible);
  const tableWidth = CHECK_COL + visible.reduce((sum, c) => sum + (drag?.key === c.key ? drag.width : c.width), 0);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    return () => {
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [measure, tableWidth, rows.length]);
  const selectedIds = rows.filter((c) => picked.has(c.id)).map((c) => c.id);
  const allChecked = rows.length > 0 && selectedIds.length === rows.length;
  const someChecked = selectedIds.length > 0 && !allChecked;
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = someChecked;
  }, [someChecked]);

  const name = (key: string) => labels.field(key, fields);
  const emptyLabel = t('launchCalendar.columns.empty');
  const opts = fieldOptions(labels, t('launchCalendar.none'));
  const bounds = periodBounds(today);
  const presets = periodPresets(today, (k) => t(`launchCalendar.list.presets.${k}`));
  const widthOf = (c: ColumnPref) => (drag?.key === c.key ? drag.width : c.width);

  const editorOf = (key: string): Editor | null => {
    switch (key) {
      case 'productId':
        return { type: 'text', patch: (v) => ({ productId: v }) };
      case 'link':
        return { type: 'text', patch: (v) => ({ link: v }) };
      case 'partner':
        return { type: 'text', patch: (v) => ({ partner: v }) };
      case 'note':
        return { type: 'text', patch: (v) => ({ note: v }) };
      case 'date':
        return { type: 'date', patch: (v) => ({ date: v }) };
      case 'earlyDate':
        return { type: 'date', patch: (v) => ({ earlyDate: v }) };
      case 'owner':
        return { type: 'select', options: managers.map((m) => ({ value: m, label: m })), patch: (v) => ({ owner: v }) };
      case 'country':
        return { type: 'select', options: opts.country, patch: (v) => ({ country: v }) };
      case 'genre':
        return { type: 'select', options: opts.genre, patch: (v) => ({ genre: v }) };
    }
    const f = fields.find((x) => `custom:${x.id}` === key);
    return f ? { type: f.type, options: f.options.map((o) => ({ value: o, label: o })), patch: (v) => ({ custom: { [f.id]: v } }) } : null;
  };

  const cell = (card: Card, key: string) => {
    if (key === 'title') {
      return (
        <span className="lc-title-cell">
          {card.collab === 'undecided' && <NewBadge />}
          <button type="button" className="lc-link" onClick={() => onOpen(card)}>
            {card.title}
          </button>
        </span>
      );
    }
    if (key === 'dday') return <DdayChip card={card} today={today} />;
    if (key === 'source') return <SourceBadge source={card.source} />;
    if (isBadgeField(key)) return <FieldBadge card={card} field={key} onPatch={onPatch} />;
    const editor = editorOf(key);
    const text = displayText(card, key, today, labels);
    if (!editor) return text;
    return (
      <InlineCell
        field={name(key)}
        title={card.title}
        display={text}
        value={cellText(card, key, today)}
        editor={editor.type}
        options={editor.options}
        onSave={(v) => onPatch(card, editor.patch(v))}
      />
    );
  };

  const toggleRow = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const runBulk = async (body: BulkBody) => {
    if (bulkBusyRef.current) return;
    bulkBusyRef.current = true;
    setBulkBusy(true);
    try {
      const done = await onBulk(selectedIds, body);
      if (done && 'remove' in body) setPicked(new Set());
    } finally {
      bulkBusyRef.current = false;
      setBulkBusy(false);
    }
  };
  const ownerInert = bulkBusy || bulkOwner === null;
  const exportCsv = (list: readonly Card[], file: string) =>
    downloadCsv(file, toCsv(list, csvColumns(visible.map((c) => c.key), fields, today, labels)));

  const startResize = (c: ColumnPref, e: ReactPointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    let last = c.width;
    const move = (ev: PointerEvent) => {
      last = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, c.width + ev.clientX - startX));
      setDrag({ key: c.key, width: last });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      setColumns(resizeColumn(columns, c.key, last));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const keyResize = (c: ColumnPref, e: KeyboardEvent<HTMLSpanElement>) => {
    const delta = e.key === 'ArrowRight' ? WIDTH_STEP : e.key === 'ArrowLeft' ? -WIDTH_STEP : 0;
    if (delta === 0) return;
    e.preventDefault();
    setColumns(resizeColumn(columns, c.key, c.width + delta));
  };

  const chips: { key: string; text: string; clear: () => void }[] = [];
  if (filters.search.trim()) {
    chips.push({ key: 'search', text: t('launchCalendar.list.chipSearch', { value: filters.search.trim() }), clear: () => onFilters({ ...filters, search: '' }) });
  }
  if (filters.period) {
    const { from, to } = filters.period;
    chips.push({ key: 'period', text: t('launchCalendar.list.chipPeriod', { from, to }), clear: () => onFilters({ ...filters, period: null }) });
  }
  for (const [key, list] of Object.entries(filters.values)) {
    if (list.length === 0) continue;
    const values = list.map((v) => (v === EMPTY ? emptyLabel : key === 'supports' ? labels.support(v) : labels.fieldValue(key, v))).join(', ');
    chips.push({
      key: `v:${key}`,
      text: t('launchCalendar.list.chipValues', { column: name(key), values }),
      clear: () => {
        const next = { ...filters.values };
        delete next[key];
        onFilters({ ...filters, values: next });
      },
    });
  }

  return (
    <div className="lc-list-view">
      <div className="lc-toolbar" role="group" aria-label={t('launchCalendar.list.toolbar')}>
        <label className="field lc-search">
          <span>{t('launchCalendar.list.search')}</span>
          <input type="search" value={filters.search} onChange={(e) => onFilters({ ...filters, search: e.target.value })} />
        </label>
        <DateRange
          value={filters.period ?? { from: bounds.min, to: bounds.max }}
          min={bounds.min}
          max={bounds.max}
          presets={presets}
          activePreset={filters.period ? preset : null}
          onChange={(next, key) => {
            setPreset(key);
            onFilters({ ...filters, period: next });
          }}
        />
        <div className="lc-toolbar-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setSettingsOpen(true)}>
            {t('launchCalendar.list.columnSettings')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => exportCsv(rows, 'launch-calendar-list.csv')}>
            {t('launchCalendar.list.csvAll')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={selectedIds.length === 0}
            onClick={() => exportCsv(rows.filter((c) => picked.has(c.id)), 'launch-calendar-selected.csv')}
          >
            {t('launchCalendar.list.csvSelected')}
          </button>
        </div>
      </div>
      {chips.length > 0 && (
        <ul className="lc-filter-chips">
          {chips.map((c) => (
            <li key={c.key}>
              <button type="button" className="chip" aria-label={t('launchCalendar.list.clearFilter', { label: c.text })} onClick={c.clear}>
                {c.text} <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="btn btn-ghost" onClick={() => onFilters(NO_FILTERS)}>
              {t('launchCalendar.list.clearAll')}
            </button>
          </li>
        </ul>
      )}
      <p className="muted lc-list-count">
        <span aria-live="polite">{t('launchCalendar.list.count', { count: rows.length })}</span>
        {activeFilterCount(filters) > 0 ? ` · ${chips.map((c) => c.text).join(' · ')}` : ''}
      </p>
      {selectedIds.length > 0 && (
        <div className="lc-bulk panel" role="group" aria-label={t('launchCalendar.list.bulkBar')}>
          <strong>{t('launchCalendar.list.selected', { count: selectedIds.length })}</strong>
          <select
            aria-label={t('launchCalendar.list.bulkOwner')}
            value={bulkOwner === null ? '' : bulkOwner === '' ? EMPTY : bulkOwner}
            onChange={(e) => setBulkOwner(e.target.value === EMPTY ? '' : e.target.value)}
          >
            <option value="" disabled>
              {t('launchCalendar.list.bulkOwner')}
            </option>
            <option value={EMPTY}>{t('launchCalendar.dialog.noneOption')}</option>
            {managers.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            aria-disabled={ownerInert || undefined}
            onClick={() => {
              if (!ownerInert && bulkOwner !== null) void runBulk({ patch: { owner: bulkOwner } });
            }}
          >
            {t('launchCalendar.list.bulkOwnerApply')}
          </button>
          <button type="button" className="btn btn-ghost lc-danger" aria-disabled={bulkBusy || undefined} onClick={() => void runBulk({ remove: true })}>
            {t('launchCalendar.list.bulkDelete')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPicked(new Set())}>
            {t('launchCalendar.list.clearSelection')}
          </button>
        </div>
      )}
      <div className={`lc-list-frame${moreRight ? ' has-more-right' : ''}`}>
        <div ref={wrapRef} className="table-wrap lc-list-wrap" onScroll={measure}>
          <table className="data-table lc-list" style={{ width: tableWidth }}>
            <caption className="sr-only">{t('launchCalendar.listCaption')}</caption>
            <colgroup>
              <col style={{ width: CHECK_COL }} />
              {visible.map((c) => (
                <col key={c.key} style={{ width: widthOf(c) }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="lc-check">
                  <input
                    ref={allRef}
                    type="checkbox"
                    aria-label={t('launchCalendar.list.selectAll')}
                    checked={allChecked}
                    onChange={() => setPicked(allChecked ? new Set() : new Set(rows.map((c) => c.id)))}
                  />
                </th>
                {visible.map((c) => {
                  const label = name(c.key);
                  const dir = sort?.key === c.key ? sort.dir : null;
                  return (
                    <th key={c.key} scope="col" aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}>
                      <div className="lc-th">
                        <span className="lc-th-name">{label}</span>
                        <ColumnMenu
                          label={label}
                          sortDir={dir}
                          onSort={(d) => setSort({ key: c.key, dir: d })}
                          filter={
                            isFilterable(c.key, fields)
                              ? {
                                  options: valueOptions(scope, c.key, labels, emptyLabel),
                                  value: filters.values[c.key] ?? [],
                                  onChange: (v) => onFilters({ ...filters, values: { ...filters.values, [c.key]: v } }),
                                }
                              : undefined
                          }
                        />
                      </div>
                      <span
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={t('launchCalendar.columns.resize', { column: label })}
                        aria-valuenow={widthOf(c)}
                        aria-valuemin={MIN_WIDTH}
                        aria-valuemax={MAX_WIDTH}
                        tabIndex={0}
                        className="lc-resize"
                        onPointerDown={(e) => startResize(c, e)}
                        onKeyDown={(e) => keyResize(c, e)}
                      />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={visible.length + 1} className="muted">
                    {t('launchCalendar.list.empty')}
                  </td>
                </tr>
              ) : (
                rows.map((card) => (
                  <tr key={card.id} data-testid="lc-row" data-card-id={card.id} className={`lc-band-${lateLevel(card, today)}`}>
                    <td className="lc-check">
                      <input
                        type="checkbox"
                        aria-label={t('launchCalendar.list.selectRow', { title: card.title })}
                        checked={picked.has(card.id)}
                        onChange={() => toggleRow(card.id)}
                      />
                    </td>
                    {visible.map((c) => (
                      <td key={c.key}>{cell(card, c.key)}</td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      {settingsOpen && (
        <ColumnSettings
          columns={columns}
          label={name}
          onChange={setColumns}
          onReset={() => setColumns(defaultColumns(fields))}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
