import { useEffect, useId, useRef, useState } from 'react';
import { AiSimBadge } from '@shared/components/Badge';
import { useI18n } from '@shared/i18n/I18nProvider';
import { FEED_SOURCES, LOW_CONFIDENCE, type ApprovalInput, type Card, type FeedSource, type FieldDef, type InboxItem, type PartnerRef } from '../domain';
import { SourceBadge } from './Badges';
import { useLabels } from './labels';
import { ReviewDialog } from './ReviewDialog';

export interface InboxProps {
  /** API(`GET /inbox`)가 정렬한 순서 그대로: 처리할 항목이 위. */
  items: readonly InboxItem[];
  pending: Record<FeedSource, number>;
  cards: readonly Card[];
  fields: readonly FieldDef[];
  /** 파트너 국가(검토 대화상자의 빈 국가 채움 미리보기용). */
  partners?: readonly PartnerRef[];
  /** 실패는 부르는 쪽이 알린다. 성공·실패 모두 부르는 쪽이 수신함을 다시 읽는다. */
  onExtract: (item: InboxItem) => Promise<boolean>;
  /** 실패하면 MockApiError 를 던진다(검토 대화상자가 보인다). */
  onApprove: (item: InboxItem, input: ApprovalInput) => Promise<void>;
  onReject: (item: InboxItem) => Promise<boolean>;
}

const isOpenItem = (item: InboxItem): boolean => item.status === 'new' || item.status === 'extracted' || item.status === 'failed';
type Action = (item: InboxItem) => Promise<unknown>;

/**
 * 자동수집 수신함: 추출 → 검토·승인(병합) 또는 반려.
 * 처리 뒤 다시 읽은 목록에서 누른 버튼이 사라져 포커스를 잃었으면 같은 항목의 다음 처리 버튼 → 다른 열린 항목의 첫 처리 버튼 → 수신함 제목 순으로 옮긴다.
 */
export function Inbox({ items, pending, cards, fields, partners = [], onExtract, onApprove, onReject }: InboxProps) {
  const { t } = useI18n();
  const labels = useLabels();
  const id = useId();
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [bulk, setBulk] = useState(false);
  const [reviewing, setReviewing] = useState<string | null>(null);
  /** 누른 즉시 다시 누르기를 막으려고 진행 중 표시를 ref 로도 둔다. */
  const busyRef = useRef(new Set<string>());
  const bulkRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  /** 처리가 끝난 항목. 다음에 목록이 바뀌면(다시 읽기) 포커스를 확인한다. */
  const pendingFocus = useRef<string | null>(null);
  const i = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.inbox.${key}`, vars);

  const seenItems = useRef(items);
  /** 누른 버튼이 사라져 포커스를 잃었으면 옮긴다. 옮겼거나 옮길 필요가 없으면 true. */
  const settleFocus = (itemId: string): boolean => {
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return false;
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-testid="lc-inbox-item"]') ?? []);
    const at = rows.findIndex((r) => r.dataset.itemId === itemId);
    const ordered = at >= 0 ? [...rows.slice(at), ...rows.slice(0, at)] : rows;
    for (const row of ordered) {
      const action = row.querySelector<HTMLElement>('[data-action]');
      if (action) {
        action.focus();
        return true;
      }
    }
    headingRef.current?.focus();
    return true;
  };
  // 다시 읽은 목록이 오거나 검토 대화상자가 닫힌 뒤 확인한다. 포커스가 살아 있는 채로 목록이 바뀌었으면 더 기다리지 않는다.
  useEffect(() => {
    const itemsChanged = seenItems.current !== items;
    seenItems.current = items;
    const itemId = pendingFocus.current;
    if (itemId === null) return;
    if (settleFocus(itemId) || itemsChanged) pendingFocus.current = null;
  }, [items, reviewing]);

  const mark = (itemId: string, on: boolean) => {
    if (on) busyRef.current.add(itemId);
    else busyRef.current.delete(itemId);
    setBusy(new Set(busyRef.current));
  };
  const run = async (item: InboxItem, action: Action) => {
    mark(item.id, true);
    try {
      await action(item);
    } finally {
      mark(item.id, false);
      // 목록이 이미 바뀌어 버튼이 사라졌으면 바로, 아니면 다시 읽은 뒤 옮긴다.
      pendingFocus.current = settleFocus(item.id) ? null : item.id;
    }
  };
  const isLocked = (itemId: string) => busyRef.current.has(itemId) || bulkRef.current;
  const act = (item: InboxItem, action: Action) => {
    if (isLocked(item.id)) return;
    void run(item, action);
  };
  const fresh = items.filter((x) => x.status === 'new');
  /** 새 항목을 하나씩 차례로 추출한다(동시에 하나). 그동안 항목 버튼과 이 버튼은 잠긴다. */
  const extractAll = async () => {
    if (bulkRef.current) return;
    const targets = fresh.filter((x) => !busyRef.current.has(x.id));
    if (targets.length === 0) return;
    bulkRef.current = true;
    setBulk(true);
    try {
      for (const item of targets) await run(item, onExtract);
    } finally {
      bulkRef.current = false;
      setBulk(false);
    }
  };
  const approve = (item: InboxItem) => async (input: ApprovalInput) => {
    await onApprove(item, input);
    pendingFocus.current = item.id;
  };
  const target = items.find((x) => x.id === reviewing) ?? null;
  const list = FEED_SOURCES.map((s) => i('pendingItem', { source: labels.source(s), count: pending[s] })).join(' · ');

  const detail = (item: InboxItem) => {
    const ex = item.extraction;
    if (item.status === 'extracted' && ex?.ok) {
      return (
        <>
          <p>
            {i('extracted', { title: ex.title, date: ex.date || t('launchCalendar.undated'), pct: Math.round(ex.confidence * 100) })} <AiSimBadge />
          </p>
          {ex.confidence < LOW_CONFIDENCE && <p className="lc-warn">{i('lowConfidence')}</p>}
          {item.match && <p>{i('match', { title: item.match.title, by: t(`launchCalendar.review.by.${item.match.by}`) })}</p>}
        </>
      );
    }
    if (item.status === 'failed' && ex && !ex.ok) {
      return (
        <p className="lc-warn">
          {t(`launchCalendar.extractFail.${ex.reason}`)} <AiSimBadge />
        </p>
      );
    }
    if (item.status === 'approved') {
      if (!item.merged) return <p>{i('created')}</p>;
      // merged 는 채운 빈칸만 담는다. 별칭·메모에 더한 내용은 따로 알린다.
      return (
        <>
          <p>{item.merged.length > 0 ? i('mergedInto', { fields: item.merged.map((f) => labels.field(f, fields)).join(', ') }) : i('mergedNone')}</p>
          <p className="muted">{i('mergedExtras')}</p>
        </>
      );
    }
    return null;
  };

  return (
    <section className="lc-inbox" aria-labelledby={`${id}-h`}>
      <div className="lc-inbox-head">
        <h3 id={`${id}-h`} ref={headingRef} tabIndex={-1}>
          {i('title')} <span className="muted">{i('open', { count: items.filter(isOpenItem).length })}</span>
        </h3>
        <button type="button" className="btn" aria-disabled={bulk || fresh.length === 0 || undefined} aria-busy={bulk || undefined} onClick={() => void extractAll()}>
          {i('extractAll')}
        </button>
      </div>
      <p className="muted">{i('pending', { list })}</p>
      {items.length === 0 ? (
        <p className="muted">{i('empty')}</p>
      ) : (
        <ul className="lc-inbox-list" ref={listRef}>
          {items.map((item) => {
            const locked = busy.has(item.id) || bulk;
            return (
              <li key={item.id} className="lc-inbox-item panel" data-testid="lc-inbox-item" data-item-id={item.id} data-status={item.status}>
                <div className="lc-inbox-meta">
                  <SourceBadge source={item.source} />
                  <span className="muted">{item.date}</span>
                  <span className={`badge lc-inbox-status is-${item.status}`}>{i(`statuses.${item.status}`)}</span>
                </div>
                <p className="lc-inbox-text">{item.text}</p>
                {detail(item)}
                <div className="lc-inbox-actions">
                  {(item.status === 'new' || item.status === 'failed') && (
                    <button type="button" className="btn btn-ghost" data-action="extract" aria-disabled={locked || undefined} onClick={() => act(item, onExtract)}>
                      {i('extract')}
                    </button>
                  )}
                  {(item.status === 'extracted' || item.status === 'failed') && (
                    <button
                      type="button"
                      className="btn"
                      data-action="review"
                      aria-disabled={locked || undefined}
                      onClick={() => {
                        if (!isLocked(item.id)) setReviewing(item.id);
                      }}
                    >
                      {i('review')}
                    </button>
                  )}
                  {isOpenItem(item) && (
                    <button type="button" className="btn btn-ghost" data-action="reject" aria-disabled={locked || undefined} onClick={() => act(item, onReject)}>
                      {i('reject')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {target && (
        <ReviewDialog item={target} cards={cards} fields={fields} partners={partners} onApprove={approve(target)} onClose={() => setReviewing(null)} />
      )}
    </section>
  );
}
