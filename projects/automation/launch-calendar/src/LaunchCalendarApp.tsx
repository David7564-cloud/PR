import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EmptyState, ErrorState, LoadingState } from '@shared/components/StatusViews';
import { useToast } from '@shared/components/Toast';
import { callApi, toMockApiError } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { enumCodec, useQueryState, type QuerySchema } from '@shared/demo-kit/useQueryState';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, type BoardData, type Card, type CardPatch, type FieldDef, type HistoryEntry, type Snapshot } from '../domain';
import type { ApplyResult } from '../handlers';
import { CHIPS, chipCounts, chipMatches, type Chip } from '../rules';
import type { ScoreResult } from '../score';
import { emptyStack, record, redoStep, undoStep, type UndoEntry, type UndoStack } from '../undo';
import type { Call } from './call';
import { CardDialog, fieldErrorKey, parseFieldErrors } from './CardDialog';
import { CardPanel } from './CardPanel';
import { FieldsPage } from './FieldsPage';
import { HistoryPage } from './HistoryPage';
import { useLabels } from './labels';
import { ListView, type BulkBody } from './ListView';
import { activeFilterCount, matchesFilters, NO_FILTERS, sanitizeFilters, type ListFilters } from './listModel';
import { MonthView } from './MonthView';
import { useReason } from './reason';
import { KIND_FILTERS, PAGES, Sidebar, type KindFilter, type Page } from './Sidebar';
import { StaleBanner } from './StaleBanner';
import { StatsView } from './StatsView';
import { SyncStatusPage } from './SyncStatusPage';
import { TodoPage } from './TodoPage';

export const VIEWS = ['list', 'month', 'stats'] as const;
export type View = (typeof VIEWS)[number];
type UndoLabel = 'create' | 'patch' | 'bulk' | 'delete';
type MoveKind = 'undo' | 'redo';
interface AppQuery { page: Page; view: View; kind: KindFilter; chip: Chip }

/** 주소 `?` 뒤에 두는 화면 상태. 모듈 상수여야 useQueryState 의 메모가 유지된다. 기본값은 주소에 쓰지 않는다. */
const QUERY: QuerySchema<AppQuery> = {
  page: enumCodec(PAGES, 'calendar'),
  view: enumCodec(VIEWS, 'list'),
  kind: enumCodec(KIND_FILTERS, 'all'),
  chip: enumCodec(CHIPS, 'all'),
};
/** 이 폭 이하에서는 사이드바가 서랍이다(CSS 의 같은 값과 맞춘다. 이 데모에서 정한 값). */
const NARROW = '(max-width: 960px)';
const isNarrow = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia(NARROW).matches;
/** 좁은 화면인지. 창 폭이 바뀌면 다시 그린다(열린 서랍의 inert·키보드 처리를 맞추려고). */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(isNarrow);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(NARROW);
    const update = () => setNarrow(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  return narrow;
}
const NO_CARDS: readonly Card[] = [];
const NO_FIELDS: readonly FieldDef[] = [];
type Opened = { id: string } | 'new' | null;

/** 카드를 바꾼 곳: 리스트 줄의 몇째 칸, 또는 카드 패널 카드의 어느 칸. */
interface FocusSpot { cardId: string; where: 'row' | 'tile'; slot: string }
const FOCUSABLE = 'button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

function focusSpot(el: Element | null): FocusSpot | null {
  if (!(el instanceof HTMLElement)) return null;
  const row = el.closest<HTMLElement>('[data-testid="lc-row"]');
  const cell = el.closest('td');
  if (row?.dataset.cardId && cell) return { cardId: row.dataset.cardId, where: 'row', slot: String(cell.cellIndex) };
  const tile = el.closest<HTMLElement>('[data-testid="lc-tile"]');
  if (tile?.dataset.cardId) return { cardId: tile.dataset.cardId, where: 'tile', slot: el.closest<HTMLElement>('[data-field]')?.dataset.field ?? 'title' };
  return null;
}

/** 다시 그린 화면에서 같은 카드의 같은 칸을 찾는다. 카드가 보이지 않으면 null. */
function findSpot(spot: FocusSpot): HTMLElement | null {
  if (spot.where === 'row') {
    const row = document.querySelector<HTMLTableRowElement>(`[data-testid="lc-row"][data-card-id="${spot.cardId}"]`);
    return row?.cells[Number(spot.slot)]?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
  }
  const tile = document.querySelector<HTMLElement>(`[data-testid="lc-tile"][data-card-id="${spot.cardId}"]`);
  if (!tile) return null;
  if (spot.slot === 'title') return tile.querySelector<HTMLElement>('.lc-tile-title');
  return tile.querySelector<HTMLElement>(`[data-field="${spot.slot}"]`)?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
}

/** 포커스가 사라졌는지(본문이거나 지워진 요소). */
function focusLost(): boolean {
  const a = document.activeElement;
  return a === null || a === document.body || !a.isConnected;
}

const sameFilters = (a: ListFilters, b: ListFilters): boolean => JSON.stringify(a) === JSON.stringify(b);

/** 출시 캘린더 앱 뼈대: 주소 상태, 한 곳에서 거르기(종류 → 리스트 조건 → 칩), 카드 변경과 실행 취소, 페이지·대화상자 연결. */
export function LaunchCalendarApp() {
  const { t } = useI18n();
  const labels = useLabels();
  const { api, version, refresh } = useDemoWorld();
  const { show: notify } = useToast();
  const reason = useReason();
  const [{ page, view, kind, chip }, setQuery] = useQueryState(QUERY);
  const [rawFilters, setRawFilters] = useState<ListFilters>(NO_FILTERS);
  const [stack, setStackState] = useState<UndoStack>(emptyStack);
  // 실행 취소 스택은 ref 가 기준이고 state 는 화면에 비추는 사본이다. 응답 직후 다시 그리기 전에 누른 버튼도 최신 스택을 읽는다.
  const stackRef = useRef<UndoStack>(stack);
  const [moving, setMoving] = useState(false);
  const movingRef = useRef(false);
  const [opened, setOpened] = useState<Opened>(null);
  const [collapsed, setCollapsed] = useState(isNarrow);
  const narrow = useNarrow();
  const drawerOpen = narrow && !collapsed;
  const panelHeadingRef = useRef<HTMLHeadingElement>(null);
  const lifetime = useLifetime(api);
  const pendingFocus = useRef<FocusSpot | null>(null);
  const pressed = useRef<MoveKind | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  /** 좁은 화면 서랍에서 고른 페이지. 그 페이지가 그려지고 서랍이 닫히면 페이지 제목으로 포커스를 옮긴다. */
  const pageFocus = useRef<Page | null>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const redoRef = useRef<HTMLButtonElement>(null);
  // 페이지 부품의 useApi 가 의존값으로 쓰므로 API 인스턴스마다 하나만 만든다.
  const call: Call = useCallback(<T,>(spec: string, body?: unknown) => callApi<T>(api, spec, body), [api]);

  const updateStack = useCallback((fn: (s: UndoStack) => UndoStack) => {
    const next = fn(stackRef.current);
    if (next === stackRef.current) return;
    stackRef.current = next;
    setStackState(next);
  }, []);

  // 실행 취소 기록, 열린 대화상자, 리스트 조건은 데모 세계(시드·시나리오)마다 따로다. 세계가 바뀌면 비운다.
  useEffect(() => {
    updateStack(emptyStack);
    setOpened(null);
    setRawFilters(NO_FILTERS);
    pendingFocus.current = null;
  }, [api, updateStack]);

  const board = useApi(() => call<BoardData>(`GET ${API}/board`), [call, version]);
  const data = board.data;
  const cards = data?.cards ?? NO_CARDS;
  const fields = data?.fields ?? NO_FIELDS;
  const today = data?.today ?? '';

  // 리스트 조건은 지금 필드에 맞춘다(필드를 지우거나 숨기거나 선택지를 줄이면 그 값 조건을 뺀다).
  // 그리는 값은 바로 맞추고, 저장한 값도 필드가 바뀔 때 맞춰 둔다(나중에 선택지가 돌아와도 옛 조건이 되살아나지 않게).
  const filters = useMemo(() => sanitizeFilters(rawFilters, fields), [rawFilters, fields]);
  useEffect(() => {
    setRawFilters((prev) => {
      const next = sanitizeFilters(prev, fields);
      return sameFilters(prev, next) ? prev : next;
    });
  }, [fields]);
  const setFilters = useCallback((next: ListFilters) => setRawFilters(sanitizeFilters(next, fields)), [fields]);

  // 거르기는 여기 한 곳: 종류 → 리스트 조건 → 칩. 칩 건수는 칩 자신을 빼고 센다.
  const scope = useMemo(() => (kind === 'all' ? cards : cards.filter((c) => c.kind === kind)), [cards, kind]);
  const listed = useMemo(() => scope.filter((c) => matchesFilters(c, filters)), [scope, filters]);
  const counts = useMemo(() => chipCounts(listed, today), [listed, today]);
  const shown = useMemo(() => listed.filter((c) => chipMatches(chip, c, today)), [listed, chip, today]);
  const openCard = opened !== null && opened !== 'new' ? (cards.find((c) => c.id === opened.id) ?? null) : null;

  // 열린 카드가 다른 곳에서 사라졌으면(일괄 삭제·실행 취소) 대화상자를 닫는다.
  useEffect(() => {
    if (opened !== null && opened !== 'new' && data && !data.cards.some((c) => c.id === opened.id)) setOpened(null);
  }, [opened, data]);

  // 칸·배지로 바꾼 카드가 구간을 옮기거나 리스트 순서가 바뀌어 포커스가 사라졌으면, 같은 카드의 같은 칸으로 돌려놓는다.
  // 카드가 더는 보이지 않으면(칩·조건에서 빠짐) 왼쪽 보기 제목으로 보낸다. 포커스가 살아 있으면 옮기지 않는다.
  useEffect(() => {
    const spot = pendingFocus.current;
    if (!spot || !data) return;
    pendingFocus.current = null;
    if (!focusLost()) return;
    (findSpot(spot) ?? headingRef.current)?.focus();
  }, [data]);

  // 실행 취소·다시 실행으로 누른 버튼이 잠기면(더 할 것이 없음) 반대 버튼으로 포커스를 옮긴다.
  useEffect(() => {
    const kindPressed = pressed.current;
    if (!kindPressed) return;
    pressed.current = null;
    const [own, other] = kindPressed === 'undo' ? [undoRef.current, redoRef.current] : [redoRef.current, undoRef.current];
    if (own?.disabled && (document.activeElement === own || focusLost())) other?.focus();
  }, [stack]);

  /**
   * 변경 요청 실패: 오류 코드만 번역해 알린다(핸들러 메시지는 보이지 않음). 입력 오류는 아는 필드 오류 코드면 그 문구를 보인다(CardDialog 와 같은 해석).
   * 이미 지워진 카드면 보드를 다시 읽는다.
   */
  const fail = (e: unknown) => {
    const err = toMockApiError(e);
    const keys = err.code === 'VALIDATION' ? [...new Set(Object.entries(parseFieldErrors(err.message)).map(([f, c]) => fieldErrorKey(f, c)))] : [];
    const text = keys.length > 0 ? keys.map((k) => t(k)).join(' ') : reason(err.code);
    notify(t('launchCalendar.actionFailed', { reason: text }), 'error');
    if (err.code === 'NOT_FOUND') refresh();
  };
  const remember = (label: UndoLabel, items: Snapshot[]) => updateStack((s) => record(s, { label, items }));

  /** 칸 바로 고치기·배지 메뉴·점수 등급 적용. 시드·시나리오가 바뀐 뒤 온 응답은 버린다(useLifetime). */
  async function patchCard(card: Card, patch: CardPatch): Promise<boolean> {
    const token = lifetime();
    const spot = focusSpot(document.activeElement);
    try {
      const snap = await call<Snapshot>(`PATCH ${API}/cards/${card.id}`, patch);
      if (token.aborted) return false;
      remember('patch', [snap]);
      notify(t('launchCalendar.app.patched', { title: card.title }), 'success');
      pendingFocus.current = spot;
      refresh();
      return true;
    } catch (e) {
      if (!token.aborted) fail(e);
      return false;
    }
  }

  /** 대화상자 저장. 실패는 대화상자가 받아 칸 옆에 보이도록 그대로 던진다. */
  async function saveCard(card: Card | null, patch: CardPatch): Promise<void> {
    const token = lifetime();
    const snap = card ? await call<Snapshot>(`PATCH ${API}/cards/${card.id}`, patch) : await call<Snapshot>(`POST ${API}/cards`, patch);
    if (token.aborted) return;
    remember(card ? 'patch' : 'create', [snap]);
    notify(t('launchCalendar.app.saved'), 'success');
    refresh();
  }

  /** 리스트 일괄 변경·선택 삭제, 대화상자 삭제. */
  async function bulk(ids: string[], body: BulkBody): Promise<boolean> {
    const token = lifetime();
    const removing = 'remove' in body;
    try {
      const res = await call<{ items: Snapshot[] }>(`POST ${API}/cards/bulk`, { ids, ...body });
      if (token.aborted) return false;
      // 알림의 장수는 서버가 실제로 바꾼 카드 수다(이미 같은 값인 카드는 빠진다). 하나도 없으면 실행 취소 기록도 남기지 않는다.
      const count = res.items.length;
      if (count === 0) notify(t('launchCalendar.app.bulkNoChange'), 'info');
      else {
        remember(removing ? 'delete' : 'bulk', res.items);
        notify(t(removing ? 'launchCalendar.app.deleted' : 'launchCalendar.app.bulkDone', { count }), 'success');
      }
      refresh();
      return true;
    } catch (e) {
      if (!token.aborted) fail(e);
      return false;
    }
  }

  /**
   * 실행 취소·다시 실행: 기록한 카드 모습을 서버에 그대로 돌려 놓는다(이력에는 되돌림으로 남는다).
   * 스택은 ref 의 최신 값을 읽고(응답 직후 다시 그리기 전에 한 번 더 눌러도 같은 작업을 다시 보내지 않게),
   * 응답 뒤 그때의 스택에서 이 작업만 옮긴다. 요청이 도는 사이 새 변경을 기록했으면(record 가 다시 실행 목록을 비움)
   * 이 작업을 반대 목록에 넣지 않는다(다시 실행이 더 나중 변경을 덮지 않게).
   * 바뀐 카드가 없으면(count 0) 그렇게 알리고, 되살리거나 되돌린 카드의 상품 ID·링크를 다른 카드가 써서 비웠으면(clearedKeys) 따로 알린다.
   * 키만 비우고 다른 변경이 없으면(count 0 이고 clearedKeys 있음) 비운 키 알림만 보인다.
   */
  async function move(kindOfMove: MoveKind) {
    if (movingRef.current) return;
    const m = (kindOfMove === 'undo' ? undoStep : redoStep)(stackRef.current);
    if (!m) return;
    const entry: UndoEntry = m.entry;
    const token = lifetime();
    movingRef.current = true;
    setMoving(true);
    try {
      const res = await call<ApplyResult>(`POST ${API}/cards/apply`, { items: m.restores });
      if (token.aborted) return;
      pressed.current = kindOfMove;
      updateStack((s) => {
        if (kindOfMove === 'undo') {
          const untouched = s.past[s.past.length - 1] === entry;
          return { past: s.past.filter((e) => e !== entry), future: untouched ? [...s.future, entry] : s.future };
        }
        const untouched = s.future[s.future.length - 1] === entry;
        return { past: untouched ? [...s.past, entry] : s.past, future: s.future.filter((e) => e !== entry) };
      });
      const done = kindOfMove === 'undo' ? 'undone' : 'redone';
      const label = t(`launchCalendar.app.undoLabels.${entry.label}`);
      const cleared = res.clearedKeys ?? [];
      // 키만 비우고 다른 변경이 없으면(count 0) 바뀐 내용 없음 대신 아래의 비운 키 알림만 보인다.
      if (res.count > 0) notify(t(`launchCalendar.app.${done}`, { label }), 'success');
      else if (cleared.length === 0) notify(t(`launchCalendar.app.${done}NoChange`, { label }), 'info');
      if (cleared.length > 0) {
        const items = cleared
          .map((c) =>
            t('launchCalendar.app.keysClearedItem', {
              title: m.restores.find((r) => r.id === c.id)?.card?.title ?? c.id,
              fields: c.fields.map((f) => labels.field(f, fields)).join(', '),
            }),
          )
          .join(', ');
        notify(t('launchCalendar.app.keysCleared', { items }), 'info');
      }
      refresh();
    } catch (e) {
      if (!token.aborted) fail(e);
    } finally {
      movingRef.current = false;
      setMoving(false);
    }
  }

  const open = (card: Card) => setOpened({ id: card.id });
  const goPage = (next: Page) => {
    setQuery({ page: next });
    // 좁은 화면의 서랍은 페이지를 고르면 닫는다. 누른 링크가 숨으므로 포커스는 새 페이지 제목으로 옮긴다(아래 효과).
    if (isNarrow()) {
      pageFocus.current = next;
      setCollapsed(true);
    }
  };
  const loaded = data !== undefined;
  // 좁은 화면에서 서랍이 열린 동안 본문은 inert(포커스·클릭·읽기 프로그램에서 빠짐). 서랍은 Esc 로 닫고 Tab 은 서랍 안에서 돈다(Sidebar).
  // React 18 은 inert 속성을 모르므로 직접 붙이고 뗀다.
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    if (drawerOpen) main.setAttribute('inert', '');
    else main.removeAttribute('inert');
  }, [drawerOpen, loaded]);
  // 페이지와 서랍 닫힘이 따로 그려져도 고른 페이지가 그려지고 서랍이 닫힌 뒤에 옮긴다.
  // 페이지 부품의 제목은 tabIndex 가 없을 수 있어 -1 을 붙여 포커스를 받게 한다(React 가 다루지 않는 속성이라 그대로 남는다).
  // 제목이 없는 화면(빈 보드)이면 서랍 펼치기 버튼으로 보낸다.
  useEffect(() => {
    if (pageFocus.current === null || pageFocus.current !== page || !collapsed || !loaded) return;
    pageFocus.current = null;
    const heading = mainRef.current?.querySelector<HTMLElement>('h2');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      heading.focus();
    } else toggleRef.current?.focus();
  }, [page, collapsed, loaded]);

  if (board.status === 'error' && data === undefined) return <ErrorState onRetry={board.retry} />;
  if (data === undefined) return <LoadingState />;

  const calendar = page === 'calendar' && cards.length > 0;
  const filterCount = activeFilterCount(filters);
  let body: ReactNode;
  if (page === 'todo') body = <TodoPage cards={scope} today={today} onOpen={open} />;
  else if (page === 'sync') {
    body = (
      <SyncStatusPage
        call={call}
        worldKey={api}
        reloadKey={version}
        cards={cards}
        fields={data.fields}
        partners={data.partners}
        notify={notify}
        onCardsChanged={refresh}
      />
    );
  } else if (page === 'history') body = <HistoryPage call={call} reloadKey={version} fields={data.fields} />;
  else if (page === 'fields') body = <FieldsPage fields={data.fields} cards={cards} call={call} notify={notify} onChanged={refresh} />;
  else if (!calendar) body = <EmptyState title={t('launchCalendar.emptyBoardTitle')} body={t('launchCalendar.emptyBoardBody')} />;
  else {
    body = (
      <>
        {view !== 'list' && filterCount > 0 && (
          <p className="lc-filter-note">
            <span>{t('launchCalendar.app.filtersActive', { count: filterCount })}</span>
            <button
              type="button"
              className="lc-link"
              onClick={() => {
                // 누른 버튼이 안내와 함께 사라지므로 포커스는 보기 제목으로 옮긴다.
                setFilters(NO_FILTERS);
                headingRef.current?.focus();
              }}
            >
              {t('launchCalendar.list.clearAll')}
            </button>
          </p>
        )}
        <div className="lc-split">
          <div className="lc-left">
            {/* 바꾼 카드가 보이지 않게 되면 포커스가 돌아오는 자리라 tabIndex -1 이다. */}
            <h2 ref={headingRef} tabIndex={-1} className="lc-view-title">
              {t(`launchCalendar.app.views.${view}`)}
            </h2>
            {/* 리스트·월 칸에는 Tab 멈춤이 많아 카드 패널로 바로 가는 버튼을 앞에 둔다(포커스를 받을 때만 보인다). */}
            <button type="button" className="btn btn-ghost lc-skip" onClick={() => panelHeadingRef.current?.focus()}>
              {t('launchCalendar.panel.skipToPanel')}
            </button>
            {view === 'list' && (
              <ListView cards={shown} scope={scope} board={data} filters={filters} onFilters={setFilters} onOpen={open} onPatch={patchCard} onBulk={bulk} />
            )}
            {view === 'month' && <MonthView cards={shown} today={today} worldKey={api} onOpen={open} />}
            {view === 'stats' && <StatsView cards={shown} />}
          </div>
          <CardPanel cards={shown} today={today} fields={data.fields} onOpen={open} onPatch={patchCard} headingRef={panelHeadingRef} />
        </div>
      </>
    );
  }

  return (
    <div className={`lc-app${collapsed ? ' is-side-collapsed' : ''}`}>
      <Sidebar
        page={page}
        onPage={goPage}
        kind={kind}
        onKind={(k) => setQuery({ kind: k })}
        chip={chip}
        onChip={(c) => setQuery({ chip: c })}
        counts={counts}
        collapsed={collapsed}
        onToggle={() => setCollapsed((v) => !v)}
        toggleRef={toggleRef}
        drawer={narrow}
      />
      <div className="lc-main" ref={mainRef}>
        {board.status === 'error' && <StaleBanner onRetry={board.retry} />}
        <div className="lc-appbar">
          {calendar && (
            <div className="lc-views" role="group" aria-label={t('launchCalendar.app.viewsLabel')}>
              {VIEWS.map((v) => (
                <button key={v} type="button" className="chip" aria-pressed={view === v} onClick={() => setQuery({ view: v })}>
                  {t(`launchCalendar.app.views.${v}`)}
                </button>
              ))}
            </div>
          )}
          <div className="lc-appbar-actions">
            <button type="button" className="btn" onClick={() => setOpened('new')}>
              {t('launchCalendar.app.newCard')}
            </button>
            {/* 더 할 것이 없으면 disabled, 요청이 도는 동안은 포커스를 지키려고 aria-disabled 와 코드 막기. */}
            <button
              ref={undoRef}
              type="button"
              className="btn btn-ghost"
              disabled={stack.past.length === 0}
              aria-disabled={moving || undefined}
              onClick={() => void move('undo')}
            >
              {t('launchCalendar.app.undo')}
            </button>
            <button
              ref={redoRef}
              type="button"
              className="btn btn-ghost"
              disabled={stack.future.length === 0}
              aria-disabled={moving || undefined}
              onClick={() => void move('redo')}
            >
              {t('launchCalendar.app.redo')}
            </button>
          </div>
        </div>
        {body}
      </div>
      {(opened === 'new' || openCard !== null) && (
        <CardDialog
          key={openCard?.id ?? 'new'}
          card={openCard}
          fields={data.fields}
          managers={data.managers}
          onSave={(patch) => saveCard(openCard, patch)}
          onDelete={(card) => bulk([card.id], { remove: true })}
          loadHistory={(cardId) => call<HistoryEntry[]>(`GET ${API}/history?cardId=${encodeURIComponent(cardId)}`)}
          score={(cardId) => call<ScoreResult>(`POST ${API}/cards/${cardId}/score`)}
          onPatch={patchCard}
          onClose={() => setOpened(null)}
        />
      )}
    </div>
  );
}
