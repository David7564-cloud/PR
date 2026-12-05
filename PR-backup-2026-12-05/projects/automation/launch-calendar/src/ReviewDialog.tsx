import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { AiSimBadge } from '@shared/components/Badge';
import { Dialog } from '@shared/components/Dialog';
import { useI18n } from '@shared/i18n/I18nProvider';
import { validateApproval, type ApprovalField, type ApprovalInput, type DuplicateHit, type FieldErrors, type InboxItem } from '../domain';

/** 승인 요청 결과. 승인 직전 중복(DUPLICATE)이면 현재 카드 기준 중복 후보를 함께 돌려준다. */
export type ApproveOutcome = { ok: true } | { ok: false; duplicates?: DuplicateHit[] };

export interface ReviewDialogProps {
  item: InboxItem;
  onSubmit: (input: ApprovalInput, confirmDuplicate: boolean) => Promise<ApproveOutcome>;
  onCancel: () => void;
}

/**
 * 사람 검토: AI 시뮬레이션 결과(또는 추출 실패 항목은 직접 입력)를 고쳐 새 카드로 등록하거나, 중복 후보 카드의 일정을 갱신한다.
 * 중복 후보가 있는데 새 카드로 등록하려면 확인 체크가 필요하다(서버가 DUPLICATE 로 막는다).
 */
export function ReviewDialog({ item, onSubmit, onCancel }: ReviewDialogProps) {
  const { t } = useI18n();
  const uid = useId();
  const extraction = item.extraction;
  const x = extraction && extraction.ok ? extraction : null;
  const [hits, setHits] = useState<DuplicateHit[]>(item.duplicates);
  const [mode, setMode] = useState<ApprovalInput['mode']>(item.duplicates.length > 0 ? 'update' : 'create');
  const [cardId, setCardId] = useState(item.duplicates[0]?.cardId ?? '');
  const [title, setTitle] = useState(x?.title ?? '');
  const [date, setDate] = useState(x?.date ?? '');
  const [partner, setPartner] = useState(x?.partner ?? '');
  const [confirm, setConfirm] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<ApprovalField>>({});
  // 승인 중 표시. disabled 대신 aria-disabled + 동기 가드(포커스가 대화상자 밖으로 빠지지 않게).
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const confirmRef = useRef<HTMLInputElement>(null);
  const [focusConfirm, setFocusConfirm] = useState(false);
  useEffect(() => {
    if (!focusConfirm) return;
    confirmRef.current?.focus();
    setFocusConfirm(false);
  }, [focusConfirm]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    const v = validateApproval({ mode, cardId, title, date, partner });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    busyRef.current = true;
    setBusy(true);
    try {
      const r = await onSubmit(v.value, mode === 'create' && confirm);
      if (!r.ok && r.duplicates && r.duplicates.length > 0) {
        // 승인 직전 중복: 후보를 보이고 확인 체크로 포커스를 옮긴다.
        setHits(r.duplicates);
        setCardId((c) => c || r.duplicates![0].cardId);
        setFocusConfirm(true);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const errId = (k: ApprovalField) => (errors[k] ? `${uid}-${k}-err` : undefined);
  const err = (k: ApprovalField) =>
    errors[k] && (
      <p id={`${uid}-${k}-err`} className="lc-error">
        {t(`launchCalendar.errors.${errors[k]}`)}
      </p>
    );

  return (
    <Dialog title={t('launchCalendar.review.title')} onClose={onCancel} testId="lc-review">
      <form className="lc-form" onSubmit={submit} noValidate>
        <p className="muted">
          <AiSimBadge /> {t('launchCalendar.review.hint')}
        </p>
        <blockquote className="lc-quote" lang="ko" aria-label={t('launchCalendar.inbox.rawText')}>
          {item.text}
        </blockquote>
        {hits.length > 0 && (
          <ul className="lc-dups">
            {hits.map((d) => (
              <li key={d.cardId} className="lc-dup">
                {t('launchCalendar.inbox.duplicate', { title: d.title, date: d.date })}
              </li>
            ))}
          </ul>
        )}
        {item.inboxDuplicates.length > 0 && (
          <ul className="lc-dups">
            {item.inboxDuplicates.map((d) => (
              <li key={d.itemId} className="lc-dup">
                {t('launchCalendar.inbox.duplicateInbox', { title: d.title, date: d.date })}
              </li>
            ))}
          </ul>
        )}
        <fieldset className="lc-mode">
          <legend>{t('launchCalendar.review.mode')}</legend>
          <label>
            <input type="radio" name={`${uid}-mode`} value="create" checked={mode === 'create'} onChange={() => setMode('create')} /> {t('launchCalendar.review.create')}
          </label>
          <label>
            <input type="radio" name={`${uid}-mode`} value="update" checked={mode === 'update'} disabled={hits.length === 0} onChange={() => setMode('update')} />{' '}
            {t('launchCalendar.review.update')}
          </label>
        </fieldset>
        {mode === 'update' ? (
          <div className="field">
            <label htmlFor={`${uid}-card`}>{t('launchCalendar.review.target')}</label>
            <select id={`${uid}-card`} value={cardId} onChange={(e) => setCardId(e.target.value)} aria-invalid={Boolean(errors.cardId)} aria-describedby={errId('cardId')}>
              {hits.map((d) => (
                <option key={d.cardId} value={d.cardId}>{`${d.title} (${d.date})`}</option>
              ))}
            </select>
            {err('cardId')}
          </div>
        ) : (
          <>
            <div className="field">
              <label htmlFor={`${uid}-title`}>{t('launchCalendar.form.title')}</label>
              <input id={`${uid}-title`} value={title} onChange={(e) => setTitle(e.target.value)} aria-invalid={Boolean(errors.title)} aria-describedby={errId('title')} />
              {err('title')}
            </div>
            <div className="field">
              <label htmlFor={`${uid}-partner`}>{t('launchCalendar.form.partner')}</label>
              <input id={`${uid}-partner`} value={partner} onChange={(e) => setPartner(e.target.value)} aria-invalid={Boolean(errors.partner)} aria-describedby={errId('partner')} />
              {err('partner')}
            </div>
            {hits.length > 0 && (
              <label className="lc-check">
                <input ref={confirmRef} type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> {t('launchCalendar.review.confirmDuplicate')}
              </label>
            )}
          </>
        )}
        <div className="field">
          <label htmlFor={`${uid}-date`}>{t('launchCalendar.form.date')}</label>
          <input id={`${uid}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={Boolean(errors.date)} aria-describedby={errId('date')} />
          {err('date')}
        </div>
        {err('mode')}
        <div className="lc-form-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {t('launchCalendar.review.cancel')}
          </button>
          <button type="submit" className="btn" aria-disabled={busy}>
            {t('launchCalendar.review.submit')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
