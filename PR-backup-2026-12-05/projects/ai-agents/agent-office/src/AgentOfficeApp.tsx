import { useEffect, useRef, useState } from 'react';
import { ErrorState, LoadingState } from '@shared/components/StatusViews';
import { useToast } from '@shared/components/Toast';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { agentStatuses, API, canContinue, type OfficeData, type PlanEdit, type Session, type Turn } from '../domain';
import { Composer } from './Composer';
import { turnFocusId } from './focus';
import { textLang } from './labels';
import { OrchestrationGraph } from './OrchestrationGraph';
import { PixelOffice } from './PixelOffice';
import { PlanEditor } from './PlanEditor';
import { useReason } from './reason';
import { SessionList } from './SessionList';
import { StaleBanner } from './StaleBanner';
import { TurnView } from './TurnView';
import { useRun } from './useRun';

export interface AgentOfficeAppProps { stepDelayMs?: number; retryDelayMs?: number }

/** 다시 그려진 뒤 옮길 포커스: 입력창, 데모 본문, 또는 턴 안 요소의 DOM id(turnFocusId). */
type FocusTarget = 'input' | 'panel' | string;

export function AgentOfficeApp({ stepDelayMs = 350, retryDelayMs = 400 }: AgentOfficeAppProps) {
  const { t } = useI18n();
  const { api, version, refresh } = useDemoWorld();
  const toast = useToast();
  const reason = useReason();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<FocusTarget | null>(null);
  // 승인·반려 요청의 동기 가드. 상태 갱신 전에 빠르게 두 번 눌러도 한 번만 보낸다.
  const actionRef = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Turn | null>(null);
  const [acting, setActing] = useState(false);
  const [sending, setSending] = useState(false);
  const runner = useRun({ stepDelayMs, retryDelayMs });
  const office = useApi(() => callApi<OfficeData>(api, `GET ${API}/office`), [api, version]);
  const session = useApi<Session | null>(
    () => (selectedId ? callApi<Session>(api, `GET ${API}/sessions/${selectedId}`) : Promise.resolve(null)),
    [api, version, selectedId],
  );

  // 화면 수명 + API 인스턴스에 묶인 중단 표시. 초기화·시드·시나리오 변경이나 화면을 떠난 뒤 늦게 도착한 응답은
  // 토스트·포커스 이동 없이 버린다(useRun 의 실행 루프와 같은 규칙).
  const lifetime = useRef({ aborted: false });
  useEffect(() => {
    const token = { aborted: false };
    lifetime.current = token;
    return () => {
      token.aborted = true;
    };
  }, [api]);

  // 시드·시나리오가 바뀌면(새 API 인스턴스) 선택·대화상자·예약된 포커스를 푼다. 저장소가 비워져 세션이 사라졌으면 선택을 푼다.
  useEffect(() => {
    setSelectedId(null);
    setEditing(null);
    pendingFocus.current = null;
  }, [api]);
  useEffect(() => {
    if (session.error?.code === 'NOT_FOUND') setSelectedId(null);
  }, [session.error]);

  // 예약된 포커스는 대상 요소가 화면에 나타난 첫 렌더에서 옮긴다(실행 타임라인·결과 요약처럼 다시 읽은 뒤 생기는 요소 포함).
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    const el = target === 'input' ? inputRef.current : target === 'panel' ? rootRef.current : document.getElementById(target);
    if (el) {
      pendingFocus.current = null;
      el.focus();
    }
  });

  // 계획 수정이 돌려준 턴. 다시 읽기가 도착할 때까지 화면에 덧씌워 이전 계획이 깜박이지 않게 한다.
  const [patched, setPatched] = useState<Turn | null>(null);
  useEffect(() => setPatched(null), [session.data]);

  const loaded = session.data && session.data.id === selectedId ? session.data : null;
  const current =
    loaded && patched && loaded.turns.some((x) => x.id === patched.id)
      ? { ...loaded, turns: loaded.turns.map((x) => (x.id === patched.id ? patched : x)) }
      : loaded;
  const lastTurn = current ? current.turns[current.turns.length - 1] : null;
  const agents = office.data?.agents ?? [];
  const statuses = agentStatuses(agents, lastTurn, lastTurn && runner.busyTurn === lastTurn.id ? runner.live : null);
  const running = runner.busyTurn !== null;
  const busy = acting || sending || running;

  /** 포커스가 본문 밖(없음)이거나 대화 기록 안에 있을 때만 결과로 옮긴다(사용자가 다른 곳으로 옮겼으면 그대로 둔다). */
  const focusIsFree = () => {
    const a = document.activeElement;
    return !a || a === document.body || (logRef.current?.contains(a) ?? false);
  };

  /** 변경 요청 → 다시 읽기. 실패는 오류 코드만 번역해 알린다(핸들러 메시지는 보이지 않음). */
  async function act<T>(spec: string, body?: unknown): Promise<T | null> {
    const token = lifetime.current;
    try {
      const result = await callApi<T>(api, spec, body);
      if (token.aborted) return null;
      refresh();
      return result;
    } catch (e) {
      if (token.aborted) return null;
      toast.show(t('agentOffice.actionFailed', { reason: reason(errorCode(e)) }), 'error');
      return null;
    }
  }
  const turnBase = (sessionId: string, turn: Turn) => `${API}/sessions/${sessionId}/turns/${turn.id}`;

  const send = async (text: string): Promise<boolean> => {
    setSending(true);
    try {
      const s = current
        ? await act<Session>(`POST ${API}/sessions/${current.id}/turns`, { instruction: text })
        : await act<Session>(`POST ${API}/sessions`, { instruction: text });
      if (s) {
        setSelectedId(s.id);
        const added = s.turns[s.turns.length - 1];
        if (added) pendingFocus.current = turnFocusId.heading(added.id);
      }
      return s !== null;
    } finally {
      setSending(false);
    }
  };
  const execute = async (sessionId: string, turn: Turn) => {
    const token = lifetime.current;
    pendingFocus.current = turnFocusId.timeline(turn.id);
    try {
      const status = await runner.run(sessionId, turn);
      if (status === null) return;
      if (status === 'success') toast.show(t('agentOffice.run.done'), 'success');
      else toast.show(t('agentOffice.run.failed'), 'error');
      if (focusIsFree()) pendingFocus.current = status === 'success' ? turnFocusId.summary(turn.id) : turnFocusId.run(turn.id);
    } catch (e) {
      if (token.aborted) return;
      toast.show(t('agentOffice.actionFailed', { reason: reason(errorCode(e)) }), 'error');
      // 실행을 시작하지 못했으면 실행(다시 실행) 버튼으로 돌아간다.
      if (focusIsFree()) pendingFocus.current = turnFocusId.run(turn.id);
    }
  };
  const approve = async (turn: Turn) => {
    if (!current || actionRef.current || running) return;
    const sessionId = current.id;
    actionRef.current = true;
    setActing(true);
    let approved: Turn | null;
    try {
      approved = await act<Turn>(`POST ${turnBase(sessionId, turn)}/approve`);
    } finally {
      actionRef.current = false;
      setActing(false);
    }
    if (!approved || lifetime.current.aborted) return;
    toast.show(t('agentOffice.plan.approved'), 'info');
    await execute(sessionId, approved);
  };
  const reject = async (turn: Turn) => {
    if (!current || actionRef.current || running) return;
    actionRef.current = true;
    setActing(true);
    try {
      if (await act<Turn>(`POST ${turnBase(current.id, turn)}/reject`)) {
        toast.show(t('agentOffice.plan.rejected'), 'success');
        // 반려 뒤 다음 행동은 지시를 바꿔 다시 보내기.
        pendingFocus.current = 'input';
      }
    } finally {
      actionRef.current = false;
      setActing(false);
    }
  };
  const saveEdit = async (edit: PlanEdit): Promise<boolean> => {
    if (!current || !editing) return false;
    const updated = await act<Turn>(`PUT ${turnBase(current.id, editing)}/plan`, edit);
    if (updated) {
      setPatched(updated);
      setEditing(null);
      toast.show(t('agentOffice.plan.saved'), 'success');
    }
    return updated !== null;
  };
  const retryOffice = () => {
    pendingFocus.current = 'panel';
    office.retry();
  };

  if (office.status === 'error' && !office.data) {
    return (
      <section aria-labelledby="ao-error-h">
        <h2 id="ao-error-h" className="sr-only">
          {t('agentOffice.officeTitle')}
        </h2>
        <ErrorState onRetry={retryOffice} />
      </section>
    );
  }
  if (!office.data) return <LoadingState />;
  const data = office.data;
  // 다시 읽기에 실패해도 마지막 내용은 그대로 두고 위에 알림을 보인다.
  const stale = (office.status === 'error' && office.data !== undefined) || (session.status === 'error' && current !== null);
  const retryStale = () => {
    office.retry();
    session.retry();
  };

  const log = () => {
    if (!selectedId) return <p className="muted">{t('agentOffice.chat.welcome')}</p>;
    if (!current) return session.status === 'error' ? <ErrorState onRetry={session.retry} /> : <LoadingState />;
    return current.turns.map((turn, i) => (
      <TurnView
        key={turn.id}
        turn={turn}
        number={i + 1}
        agents={agents}
        live={runner.busyTurn === turn.id ? runner.live : null}
        busy={busy}
        isLast={i === current.turns.length - 1}
        onApprove={(tn) => void approve(tn)}
        onReject={(tn) => void reject(tn)}
        onEdit={(tn) => setEditing(tn)}
        onRun={(tn) => void execute(current.id, tn)}
        onContinue={() => inputRef.current?.focus()}
      />
    ));
  };

  return (
    <div className="ao" ref={rootRef} tabIndex={-1}>
      <p className="muted ao-intro">{t('agentOffice.intro')}</p>
      {data.candidates === 0 && <p className="ao-warn">{t('agentOffice.noCandidates')}</p>}
      {stale && <StaleBanner onRetry={retryStale} />}
      <div className="ao-top">
        <PixelOffice agents={agents} statuses={statuses} />
        <OrchestrationGraph turn={lastTurn} agents={agents} statuses={statuses} />
      </div>
      <div className="ao-main">
        <SessionList
          sessions={data.sessions}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onNew={() => {
            setSelectedId(null);
            inputRef.current?.focus();
          }}
        />
        <section className="ao-chat panel" aria-labelledby="ao-chat-h">
          <h2 id="ao-chat-h" lang={current ? textLang(current.title) : undefined}>
            {current ? current.title : t('agentOffice.chat.newTitle')}
          </h2>
          <div className="ao-log" role="log" aria-label={t('agentOffice.chat.label')} tabIndex={0} ref={logRef}>
            {log()}
          </div>
          <Composer
            samples={data.samples}
            onSend={send}
            blocked={acting || running || (current !== null && !canContinue(current))}
            continuing={current !== null}
            inputRef={inputRef}
          />
        </section>
      </div>
      {editing && <PlanEditor turn={editing} agents={agents} onSubmit={saveEdit} onCancel={() => setEditing(null)} />}
    </div>
  );
}
