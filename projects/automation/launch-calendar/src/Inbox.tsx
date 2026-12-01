import { useEffect, useRef, useState } from 'react';
import { AiSimBadge } from '@shared/components/Badge';
import { EmptyState, ErrorState, LoadingState } from '@shared/components/StatusViews';
import { useToast } from '@shared/components/Toast';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, findDuplicates, LOW_CONFIDENCE, type ApprovalInput, type BoardData, type DuplicateHit, type InboxData, type InboxItem, type SyncResult } from '../domain';
import { useReason } from './reason';
import { ReviewDialog, type ApproveOutcome } from './ReviewDialog';
import { StaleBanner } from './StaleBanner';
import { SyncPanel } from './SyncPanel';
import { useSync } from './useSync';

/** 목록이 다시 그려진 뒤 옮길 포커스: 그 항목의 검토 버튼, 그 항목 다음(또는 앞)의 처리 버튼, 목록 제목. */
type FocusTarget = { kind: 'review'; itemId: string } | { kind: 'after'; itemId: string } | { kind: 'heading' };

const HEADING_ID = 'lc-inbox-h';

/** 목록에서 포커스를 옮길 곳을 찾는다. 처리 버튼이 있는 다음 항목 → 앞 항목 → 목록 제목. */
function focusTarget(target: FocusTarget): void {
  const heading = () => document.getElementById(HEADING_ID)?.focus();
  if (target.kind === 'heading') return heading();
  const row = document.querySelector<HTMLElement>(`[data-item-id="${target.itemId}"]`);
  if (target.kind === 'review') {
    const review = row?.querySelector<HTMLElement>('[data-action=review]');
    if (review) return review.focus();
  }
  const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-testid=lc-inbox-item]'));
  const at = row ? rows.indexOf(row) : -1;
  const ordered = at >= 0 ? [...rows.slice(at + 1), ...rows.slice(0, at).reverse()] : rows;
  for (const r of ordered) {
    const action = r.querySelector<HTMLElement>('[data-action]');
    if (action) return action.focus();
  }
  heading();
}

/**
 * 피드 동기화 → AI 시뮬레이션 추출 → 중복 표시 → 사람 검토(승인·반려). 처리 뒤에도 포커스가 사라지지 않게 옮긴다.
 * 시드·시나리오가 바뀌었거나 화면을 떠난 뒤 온 응답은 알리지도 다시 읽지도 않고, 여러 항목 추출은 남은 항목을 보내지 않는다(useLifetime).
 */
export function Inbox({ syncRetryDelayMs }: { syncRetryDelayMs?: number }) {
  const { t } = useI18n();
  const { api, version, refresh } = useDemoWorld();
  const toast = useToast();
  const reason = useReason();
  const sync = useSync(syncRetryDelayMs);
  const inbox = useApi(() => callApi<InboxData>(api, `GET ${API}/inbox`), [api, version]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [reviewing, setReviewing] = useState<InboxItem | null>(null);
  const pendingFocus = useRef<FocusTarget | null>(null);
  const lifetime = useLifetime(api);

  useEffect(() => {
    if (inbox.status !== 'success' || !pendingFocus.current) return;
    const target = pendingFocus.current;
    pendingFocus.current = null;
    focusTarget(target);
  }, [inbox.status, inbox.data]);

  const fail = (e: unknown) => toast.show(t('launchCalendar.actionFailed', { reason: reason(errorCode(e)) }), 'error');

  const runSync = async () => {
    const run = await sync.run();
    if (!run) return;
    if (run.status === 'success') toast.show(t('launchCalendar.sync.done', { count: (run.result as SyncResult).imported }), 'success');
    else toast.show(t('launchCalendar.sync.failed'), 'error');
  };
  /** 하나 또는 여러 항목 추출. 여러 개면 진행(n/m)을 보이고 실패는 요약 토스트 하나로 알린다. */
  const extract = async (items: InboxItem[], focus: FocusTarget | null) => {
    if (busyRef.current || items.length === 0) return;
    busyRef.current = true;
    const token = lifetime();
    setBusy(true);
    let done = 0;
    const failures: unknown[] = [];
    setProgress(items.length > 1 ? { done: 0, total: items.length } : null);
    for (const it of items) {
      if (token.aborted) break;
      try {
        await callApi(api, `POST ${API}/inbox/${it.id}/extract`);
      } catch (e) {
        failures.push(e);
      }
      done += 1;
      if (items.length > 1) setProgress({ done, total: items.length });
    }
    busyRef.current = false;
    setBusy(false);
    setProgress(null);
    if (token.aborted) return;
    if (failures.length > 0) {
      if (items.length === 1) fail(failures[0]);
      else toast.show(t('launchCalendar.inbox.extractFailedSummary', { count: failures.length }), 'error');
    }
    if (failures.length < items.length) toast.show(t('launchCalendar.inbox.extracted'), 'success');
    pendingFocus.current = focus;
    refresh();
  };
  const reject = async (it: InboxItem) => {
    const token = lifetime();
    try {
      await callApi(api, `POST ${API}/inbox/${it.id}/reject`);
      if (token.aborted) return;
      toast.show(t('launchCalendar.inbox.rejected'), 'success');
    } catch (e) {
      if (token.aborted) return;
      fail(e);
    }
    pendingFocus.current = { kind: 'after', itemId: it.id };
    refresh();
  };
  /** 현재 카드 기준 중복 후보(서버와 같은 findDuplicates). 보드 조회가 실패하면 빈 목록. */
  const currentDuplicates = async (input: ApprovalInput): Promise<DuplicateHit[]> => {
    try {
      const board = await callApi<BoardData>(api, `GET ${API}/board`);
      return findDuplicates({ title: input.title, date: input.date, partner: input.partner || null }, board.cards);
    } catch {
      return [];
    }
  };
  const approve = async (input: ApprovalInput, confirmDuplicate: boolean): Promise<ApproveOutcome> => {
    if (!reviewing) return { ok: false };
    const itemId = reviewing.id;
    const token = lifetime();
    try {
      await callApi(api, `POST ${API}/inbox/${itemId}/approve`, { ...input, confirmDuplicate });
      if (token.aborted) return { ok: false };
      toast.show(t('launchCalendar.inbox.approved'), 'success');
      pendingFocus.current = { kind: 'after', itemId };
      setReviewing(null);
      refresh();
      return { ok: true };
    } catch (e) {
      if (token.aborted) return { ok: false };
      fail(e);
      const code = errorCode(e);
      if (code === 'DUPLICATE') {
        refresh();
        return { ok: false, duplicates: await currentDuplicates(input) };
      }
      // 대상 카드가 지워졌거나(NOT_FOUND) 다른 곳에서 이미 처리된 항목(INVALID_STATE)은 대화상자를 닫고 목록을 새로 읽는다.
      if (code === 'NOT_FOUND' || code === 'INVALID_STATE') {
        pendingFocus.current = { kind: 'review', itemId };
        setReviewing(null);
        refresh();
      }
      return { ok: false };
    }
  };

  const list = ({ items, pendingFeed }: InboxData) => {
    const fresh = items.filter((i) => i.status === 'new');
    return (
      <>
        <h3 id={HEADING_ID} tabIndex={-1}>
          {t('launchCalendar.inbox.listTitle')}
        </h3>
        <div className="lc-inbox-bar">
          <p>{t('launchCalendar.inbox.pending', { count: pendingFeed })}</p>
          <span className="lc-live" role="status" aria-live="polite">
            {progress ? t('launchCalendar.inbox.extractProgress', progress) : ''}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            aria-disabled={busy || fresh.length === 0}
            onClick={() => void extract(fresh, null)}
          >
            {t('launchCalendar.inbox.extractAll')}
          </button>
        </div>
        {items.length === 0 ? (
          <EmptyState title={t('launchCalendar.inbox.empty')} body={t('launchCalendar.inbox.emptyBody')} />
        ) : (
          <ul className="lc-inbox-list" aria-labelledby={HEADING_ID}>
            {items.map((it) => (
              <InboxRow
                key={it.id}
                item={it}
                busy={busy}
                onExtract={(i) => void extract([i], { kind: 'review', itemId: i.id })}
                onReview={setReviewing}
                onReject={(i) => void reject(i)}
              />
            ))}
          </ul>
        )}
      </>
    );
  };

  return (
    <div className="lc-inbox">
      <p className="muted">{t('launchCalendar.inbox.intro')}</p>
      <SyncPanel sync={sync} onRun={() => void runSync()} />
      {inbox.status === 'error' && inbox.data === undefined ? (
        <ErrorState
          onRetry={() => {
            pendingFocus.current = { kind: 'heading' };
            inbox.retry();
          }}
        />
      ) : inbox.data === undefined ? (
        <LoadingState />
      ) : (
        <>
          {inbox.status === 'error' && <StaleBanner onRetry={inbox.retry} />}
          {list(inbox.data)}
        </>
      )}
      {reviewing && <ReviewDialog item={reviewing} onSubmit={approve} onCancel={() => setReviewing(null)} />}
    </div>
  );
}

interface RowProps {
  item: InboxItem;
  busy: boolean;
  onExtract: (item: InboxItem) => void;
  onReview: (item: InboxItem) => void;
  onReject: (item: InboxItem) => void;
}

function InboxRow({ item, busy, onExtract, onReview, onReject }: RowProps) {
  const { t } = useI18n();
  const x = item.extraction;
  const canExtract = item.status === 'new' || item.status === 'failed';
  const canReview = item.status === 'extracted' || item.status === 'failed';
  return (
    <li className="lc-inbox-item panel" data-testid="lc-inbox-item" data-item-id={item.id} data-status={item.status}>
      <p className="lc-meta">
        <span className="badge">{t(`launchCalendar.inbox.source.${item.source}`)}</span>
        <span>{item.date}</span>
        <span className="badge">{t(`launchCalendar.inbox.status.${item.status}`)}</span>
      </p>
      {/* 합성 피드 원문은 한국어다. 영어 화면에서도 보조 기술이 한국어로 읽도록 lang 을 둔다. */}
      <blockquote className="lc-quote" lang="ko" aria-label={t('launchCalendar.inbox.rawText')}>
        {item.text}
      </blockquote>
      {x && (
        <div className="lc-extract">
          <AiSimBadge />
          {x.ok ? (
            <>
              <span>
                {t('launchCalendar.inbox.result')}: <b data-testid="lc-extracted-title">{x.title}</b> · {x.date}
              </span>
              <span className={x.confidence < LOW_CONFIDENCE ? 'lc-low' : undefined}>
                {t('launchCalendar.inbox.confidence', { value: Math.round(x.confidence * 100) })}
                {x.confidence < LOW_CONFIDENCE ? ` · ${t('launchCalendar.inbox.lowConfidence')}` : ''}
              </span>
            </>
          ) : (
            <span className="lc-low">{t(`launchCalendar.inbox.fail.${x.reason}`)}</span>
          )}
        </div>
      )}
      {item.duplicates.map((d) => (
        <p key={d.cardId} className="lc-dup">
          {t('launchCalendar.inbox.duplicate', { title: d.title, date: d.date })}
        </p>
      ))}
      {item.inboxDuplicates.map((d) => (
        <p key={d.itemId} className="lc-dup">
          {t('launchCalendar.inbox.duplicateInbox', { title: d.title, date: d.date })}
        </p>
      ))}
      {(canExtract || canReview) && (
        <div className="lc-inbox-actions">
          {canExtract && (
            <button
              type="button"
              className="btn btn-ghost"
              data-action="extract"
              aria-disabled={busy}
              onClick={() => {
                if (!busy) onExtract(item);
              }}
            >
              {t('launchCalendar.inbox.extract')}
            </button>
          )}
          {canReview && (
            <button type="button" className="btn" data-action="review" onClick={() => onReview(item)}>
              {t('launchCalendar.inbox.review')}
            </button>
          )}
          <button type="button" className="btn btn-ghost" data-action="reject" onClick={() => onReject(item)}>
            {t('launchCalendar.inbox.reject')}
          </button>
        </div>
      )}
    </li>
  );
}
