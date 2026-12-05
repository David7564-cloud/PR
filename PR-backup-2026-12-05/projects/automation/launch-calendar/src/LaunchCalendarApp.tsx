import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { BarChart } from '@shared/components/charts';
import { EmptyState, ErrorState, LoadingState } from '@shared/components/StatusViews';
import { useToast } from '@shared/components/Toast';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { downloadCsv, toCsv } from '@shared/demo-kit/csv';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { STAGES, type Stage } from '@synthetic/world';
import { API, CARD_CSV_COLUMNS, cardsByStage, LC_ID, type BoardData, type Card, type CardInput } from '../domain';
import { Board } from './Board';
import { CardForm } from './CardForm';
import { CardHistory } from './CardHistory';
import { DueSoon } from './DueSoon';
import { Inbox } from './Inbox';
import { MonthCalendar } from './MonthCalendar';
import { useReason } from './reason';
import { StaleBanner } from './StaleBanner';

const TABS = ['board', 'calendar', 'inbox'] as const;
type Tab = (typeof TABS)[number];

/** 보드가 다시 그려진 뒤 옮길 포커스: 카드의 단계 선택, 열 제목, 탭 패널. */
type FocusTarget = { kind: 'card'; cardId: string } | { kind: 'column'; stage: Stage } | { kind: 'panel' };

export function LaunchCalendarApp({ syncRetryDelayMs }: { syncRetryDelayMs?: number }) {
  const { t } = useI18n();
  const { api, version, refresh, seed } = useDemoWorld();
  const toast = useToast();
  const reason = useReason();
  const [tab, setTab] = useState<Tab>('board');
  const [editing, setEditing] = useState<Card | 'new' | null>(null);
  const [historyOf, setHistoryOf] = useState<Card | null>(null);
  const board = useApi(() => callApi<BoardData>(api, `GET ${API}/board`), [api, version]);
  const stageName = (s: Stage) => t(`launchCalendar.stages.${s}`);
  const panelRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<FocusTarget | null>(null);
  const lifetime = useLifetime(api);

  // 변경·다시 시도 뒤 목록이 다시 그려지면 포커스를 알맞은 곳으로 옮긴다(본문으로 빠지지 않게).
  useEffect(() => {
    if (board.status !== 'success' || !pendingFocus.current) return;
    const target = pendingFocus.current;
    pendingFocus.current = null;
    const panel = () => panelRef.current?.focus();
    if (target.kind === 'card') {
      const el = document.querySelector<HTMLElement>(`[data-card-id="${target.cardId}"] select`);
      if (el) el.focus();
      else panel();
    } else if (target.kind === 'column') {
      const el = document.getElementById(`lc-col-${target.stage}`);
      if (el) el.focus();
      else panel();
    } else panel();
  }, [board.status, board.data]);

  /**
   * 변경 요청 → 성공 토스트·다시 조회. 실패는 오류 코드만 번역해 보인다(핸들러 메시지는 보이지 않음).
   * 시드·시나리오가 바뀌었거나 화면을 떠난 뒤 온 응답은 알리지도 다시 읽지도 않는다(useLifetime).
   */
  async function run<T>(spec: string, body: unknown, success: string, focus?: (data: T) => FocusTarget | null): Promise<boolean> {
    const token = lifetime();
    try {
      const data = await callApi<T>(api, spec, body);
      if (token.aborted) return false;
      toast.show(success, 'success');
      pendingFocus.current = focus ? focus(data) : null;
      refresh();
      return true;
    } catch (e) {
      if (token.aborted) return false;
      const code = errorCode(e);
      toast.show(t('launchCalendar.actionFailed', { reason: reason(code) }), 'error');
      // 다른 곳에서 이미 지워진 카드: 열린 폼을 닫고 보드를 다시 읽는다.
      if (code === 'NOT_FOUND') {
        pendingFocus.current = { kind: 'panel' };
        setEditing(null);
        setHistoryOf(null);
        refresh();
      }
      return false;
    }
  }
  const save = async (input: CardInput): Promise<boolean> => {
    // 저장된 카드의 단계 선택으로 포커스를 옮긴다(대화상자가 돌려준 수정 버튼은 열이 바뀌면 사라질 수 있음).
    const toCard = (c: Card): FocusTarget => ({ kind: 'card', cardId: c.id });
    const done =
      editing && editing !== 'new'
        ? await run<Card>(`PUT ${API}/cards/${editing.id}`, input, t('launchCalendar.saved'), toCard)
        : await run<Card>(`POST ${API}/cards`, input, t('launchCalendar.saved'), toCard);
    if (done) setEditing(null);
    return done;
  };
  const move = (card: Card, stage: Stage) =>
    void run(`PATCH ${API}/cards/${card.id}/stage`, { stage }, t('launchCalendar.moved', { title: card.title, stage: stageName(stage) }), () => ({
      kind: 'card',
      cardId: card.id,
    }));
  const remove = (card: Card) => {
    if (!window.confirm(t('launchCalendar.confirmDelete', { title: card.title }))) return;
    // 삭제 뒤 포커스: 같은 열의 다음 카드(없으면 앞 카드), 열이 비면 열 제목.
    const column = board.data ? cardsByStage(board.data.cards)[card.stage] : [];
    const at = column.findIndex((c) => c.id === card.id);
    const neighbour = column[at + 1] ?? column[at - 1];
    const target: FocusTarget = neighbour ? { kind: 'card', cardId: neighbour.id } : { kind: 'column', stage: card.stage };
    void run(`DELETE ${API}/cards/${card.id}`, undefined, t('launchCalendar.deleted'), () => target);
  };
  const retryBoard = () => {
    pendingFocus.current = { kind: 'panel' };
    board.retry();
  };
  const exportCsv = () => {
    if (board.data) downloadCsv(`${LC_ID}-seed-${seed}.csv`, toCsv(board.data.cards, CARD_CSV_COLUMNS));
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.indexOf(tab);
    const next =
      e.key === 'ArrowRight'
        ? TABS[(i + 1) % TABS.length]
        : e.key === 'ArrowLeft'
          ? TABS[(i + TABS.length - 1) % TABS.length]
          : e.key === 'Home'
            ? TABS[0]
            : e.key === 'End'
              ? TABS[TABS.length - 1]
              : null;
    if (!next) return;
    e.preventDefault();
    setTab(next);
    document.getElementById(`lc-tab-${next}`)?.focus();
  };

  const boardOrCalendar = () => {
    if (board.status === 'error' && board.data === undefined) return <ErrorState onRetry={retryBoard} />;
    if (board.data === undefined) return <LoadingState />;
    // 다시 읽기에 실패해도 마지막 데이터는 그대로 보이고 위에 알림을 둔다.
    const stale = board.status === 'error' ? <StaleBanner onRetry={retryBoard} /> : null;
    const { cards, today } = board.data;
    if (cards.length === 0)
      return (
        <>
          {stale}
          <EmptyState title={t('launchCalendar.emptyBoardTitle')} body={t('launchCalendar.emptyBoardBody')} />
        </>
      );
    if (tab === 'calendar')
      return (
        <>
          {stale}
          <MonthCalendar cards={cards} today={today} onOpen={setEditing} />
        </>
      );
    const groups = cardsByStage(cards);
    return (
      <div className="lc-layout">
        {stale && <div className="lc-layout-full">{stale}</div>}
        <div className="lc-main">
          <Board cards={cards} onEdit={setEditing} onDelete={remove} onHistory={setHistoryOf} onMove={move} />
          <BarChart title={t('launchCalendar.stageChartTitle')} data={STAGES.map((s) => ({ label: stageName(s), value: groups[s].length }))} height={200} />
        </div>
        <aside className="lc-side">
          <DueSoon cards={cards} today={today} />
        </aside>
      </div>
    );
  };

  return (
    <div className="lc">
      <div className="lc-head">
        <div role="tablist" aria-label={t('launchCalendar.tabsLabel')} className="lc-tabs">
          {TABS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`lc-tab-${k}`}
              aria-controls={tab === k ? `lc-panel-${k}` : undefined}
              aria-selected={tab === k}
              tabIndex={tab === k ? 0 : -1}
              onClick={() => setTab(k)}
              onKeyDown={onTabKey}
            >
              {t(`launchCalendar.tabs.${k}`)}
            </button>
          ))}
        </div>
        <div className="lc-actions">
          <button type="button" className="btn" disabled={!board.data} onClick={() => setEditing('new')}>
            {t('launchCalendar.newCard')}
          </button>
          <button type="button" className="btn btn-ghost" disabled={!board.data || board.data.cards.length === 0} onClick={exportCsv}>
            {t('launchCalendar.exportCsv')}
          </button>
        </div>
      </div>
      <div role="tabpanel" id={`lc-panel-${tab}`} aria-labelledby={`lc-tab-${tab}`} className="lc-panel" tabIndex={-1} ref={panelRef}>
        <h2 className="sr-only">{t(`launchCalendar.tabs.${tab}`)}</h2>
        {tab === 'inbox' ? <Inbox syncRetryDelayMs={syncRetryDelayMs} /> : boardOrCalendar()}
      </div>
      {editing !== null && board.data && (
        <CardForm
          initial={editing === 'new' ? null : editing}
          today={board.data.today}
          managers={board.data.managers}
          partners={board.data.partners}
          onSubmit={save}
          onCancel={() => setEditing(null)}
        />
      )}
      {historyOf && <CardHistory card={historyOf} onClose={() => setHistoryOf(null)} />}
    </div>
  );
}
