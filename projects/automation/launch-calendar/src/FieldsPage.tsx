import { useEffect, useId, useRef, useState } from 'react';
import { Dialog } from '@shared/components/Dialog';
import type { ToastKind } from '@shared/components/Toast';
import { errorCode, toMockApiError } from '@shared/demo-kit/callApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, customValueOk, FIELD_TYPES, MAX_FIELDS, type Card, type FieldDef, type FieldError, type FieldType } from '../domain';
import type { Call } from './call';
import { parseFieldErrors } from './CardDialog';
import { useReason } from './reason';

/** 대화상자가 보내는 필드 정의(서버 FieldInput 과 같은 모양). */
export interface FieldDraft {
  name: string;
  type: FieldType;
  options: string[];
  hidden: boolean;
}
const DRAFT_KEYS: readonly string[] = ['name', 'type', 'options', 'hidden'];

/**
 * 고친 정의로 저장하면 값이 지워질 카드 수. 서버는 새 정의에 맞지 않는 값을 지운다
 * (형식 바꾸기, 선택지 지우기, 선택지 이름 바꾸기는 지우기 + 더하기라 옛 이름 값이 지워진다).
 */
export function affectedCards(field: FieldDef, draft: FieldDraft, cards: readonly Card[]): number {
  const next: FieldDef = { ...field, type: draft.type, options: [...new Set(draft.options.map((o) => o.trim()).filter((o) => o !== ''))] };
  return cards.filter((c) => {
    const v = c.custom[field.id];
    return v !== undefined && !customValueOk(next, v);
  }).length;
}

/** 필드를 지우면 값이 지워질 카드 수: 그 필드에 값이 있는 카드(affectedCards 와 같은 '값 있음' 기준). */
export function cardsWithValue(field: FieldDef, cards: readonly Card[]): number {
  return cards.filter((c) => c.custom[field.id] !== undefined).length;
}

interface FieldDialogProps {
  /** null 이면 새 필드. */
  field: FieldDef | null;
  /** 값이 지워질 카드 수를 세는 데 쓰는 지금 카드 목록. */
  cards: readonly Card[];
  onSave: (draft: FieldDraft) => Promise<void>;
  onClose: () => void;
}

function FieldDialog({ field, cards, onSave, onClose }: FieldDialogProps) {
  const { t } = useI18n();
  const reason = useReason();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(field?.name ?? '');
  const [type, setType] = useState<FieldType>(field?.type ?? 'text');
  const [options, setOptions] = useState(field?.options.join(', ') ?? '');
  const [hidden, setHidden] = useState(field?.hidden ?? false);
  const [errors, setErrors] = useState<Record<string, FieldError>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const saveRef = useRef<HTMLButtonElement>(null);
  /** 값을 지우는 저장을 확인받는 중인 정의(JSON). 정의를 다시 고치면 확인은 사라진다. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const f = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.fieldsPage.${key}`, vars);

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const draft: FieldDraft = {
    name,
    type,
    options: type === 'select' ? options.split(',').map((s) => s.trim()).filter((s) => s !== '') : [],
    hidden,
  };
  const draftKey = JSON.stringify(draft);
  const affected = field ? affectedCards(field, draft, cards) : 0;
  const askClear = confirming === draftKey && affected > 0;

  const save = async (confirmed: boolean) => {
    if (busyRef.current) return;
    if (affected > 0 && !confirmed) {
      setConfirming(draftKey);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setErrors({});
    setFailure('');
    try {
      await onSave(draft);
      onClose();
    } catch (e) {
      const err = toMockApiError(e);
      const all = err.code === 'VALIDATION' ? parseFieldErrors(err.message) : {};
      const shown = Object.fromEntries(Object.entries(all).filter(([k]) => DRAFT_KEYS.includes(k)));
      setErrors(shown);
      // 확인 칸은 닫는다. 그 안의 버튼에 있던 포커스는 저장 버튼으로 돌린다(칸 오류가 있으면 그 칸으로 간다).
      setConfirming(null);
      if (Object.keys(shown).length === 0) saveRef.current?.focus();
      if (Object.keys(shown).length === 0 || Object.keys(shown).length < Object.keys(all).length) setFailure(f('saveFailed', { reason: reason(err.code) }));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const ariaFor = (key: string, hint = '') => {
    const ids = [hint, errors[key] ? `${id}-${key}-err` : ''].filter((s) => s !== '').join(' ');
    return { 'aria-invalid': errors[key] ? true : undefined, 'aria-describedby': ids || undefined };
  };
  const errorText = (key: string) =>
    errors[key] ? (
      <p id={`${id}-${key}-err`} className="lc-field-error">
        {t(`launchCalendar.errors.${errors[key]}`)}
      </p>
    ) : null;

  return (
    <Dialog title={field ? f('editTitle', { name: field.name }) : f('newTitle')} onClose={onClose} testId="lc-field-dialog">
      <form
        ref={formRef}
        className="lc-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <div className="field lc-form-field">
          <label htmlFor={`${id}-name`}>{f('name')}</label>
          <input id={`${id}-name`} type="text" value={name} onChange={(e) => setName(e.target.value)} {...ariaFor('name')} />
          {errorText('name')}
        </div>
        <div className="field lc-form-field">
          <label htmlFor={`${id}-type`}>{f('type')}</label>
          <select id={`${id}-type`} value={type} onChange={(e) => setType(e.target.value as FieldType)} {...ariaFor('type')}>
            {FIELD_TYPES.map((ft) => (
              <option key={ft} value={ft}>
                {f(`types.${ft}`)}
              </option>
            ))}
          </select>
          {errorText('type')}
        </div>
        {type === 'select' && (
          <div className="field lc-form-field">
            <label htmlFor={`${id}-options`}>{f('options')}</label>
            <input id={`${id}-options`} type="text" value={options} onChange={(e) => setOptions(e.target.value)} {...ariaFor('options', `${id}-options-hint`)} />
            <p id={`${id}-options-hint`} className="muted lc-hint">
              {f('optionsHint')}
            </p>
            {errorText('options')}
          </div>
        )}
        <label className="lc-check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> {f('hide')}
        </label>
        {field && <p className="muted">{f('clearWarning')}</p>}
        {askClear && (
          <div role="alert" className="lc-warn lc-confirm-clear">
            <p>{f('confirmClear', { count: affected })}</p>
            <button type="button" className="btn lc-danger" aria-disabled={busy || undefined} onClick={() => void save(true)}>
              {f('confirmSave')}
            </button>
          </div>
        )}
        {failure && (
          <p role="alert" className="lc-form-failure">
            {failure}
          </p>
        )}
        <div className="lc-form-actions">
          <button ref={saveRef} type="submit" className="btn" aria-disabled={busy || undefined}>
            {f('save')}
          </button>
        </div>
      </form>
      <div className="lc-dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          {t('launchCalendar.close')}
        </button>
      </div>
    </Dialog>
  );
}

export interface FieldsPageProps {
  fields: readonly FieldDef[];
  /** 지금 카드 목록(거르지 않은 전체). 정의를 고치거나 필드를 지우면 값이 지워질 카드 수를 먼저 알린다. */
  cards: readonly Card[];
  call: Call;
  notify: (message: string, kind?: ToastKind) => void;
  /** 필드가 바뀌었다. 앱은 보드를 다시 읽는다. */
  onChanged: () => void;
}

type Editing = { field: FieldDef | null } | null;

/** 사용자 정의 필드 스키마 편집. 정의 변경은 이력·실행 취소에 남지 않는다. */
export function FieldsPage({ fields, cards, call, notify, onChanged }: FieldsPageProps) {
  const { t } = useI18n();
  const reason = useReason();
  const id = useId();
  const [editing, setEditing] = useState<Editing>(null);
  /** 지우기를 확인받는 중인 필드. */
  const [deleting, setDeleting] = useState<FieldDef | null>(null);
  /** 지우는 중인 필드 id(필드마다 따로). 누른 즉시 다시 누르기를 막으려고 ref 로도 둔다. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const busyRef = useRef(new Set<string>());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const f = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.fieldsPage.${key}`, vars);
  const full = fields.length >= MAX_FIELDS;

  const save = (target: FieldDef | null) => async (draft: FieldDraft) => {
    if (target) {
      const { cleared } = await call<{ field: FieldDef; cleared: number }>(`PATCH ${API}/fields/${target.id}`, draft);
      notify(cleared > 0 ? f('updatedCleared', { name: draft.name.trim(), cleared }) : f('updated', { name: draft.name.trim() }), 'success');
    } else {
      await call<FieldDef>(`POST ${API}/fields`, draft);
      notify(f('added', { name: draft.name.trim() }), 'success');
    }
    onChanged();
  };

  const markBusy = (fieldId: string, on: boolean) => {
    if (on) busyRef.current.add(fieldId);
    else busyRef.current.delete(fieldId);
    setBusy(new Set(busyRef.current));
  };

  const remove = async (field: FieldDef) => {
    if (busyRef.current.has(field.id)) return;
    markBusy(field.id, true);
    try {
      const { cleared } = await call<{ id: string; cleared: number }>(`DELETE ${API}/fields/${field.id}`);
      notify(f('deleted', { name: field.name, cleared }), 'success');
      // 지운 필드의 행(과 그 삭제 버튼)이 사라지므로, 포커스가 거기 있었거나 잃었으면 필드 추가 버튼(없으면 제목)으로 옮긴다.
      const active = document.activeElement;
      if (!active || active === document.body || !active.isConnected || (active instanceof HTMLElement && active.dataset.deleteId === field.id)) {
        (addRef.current ?? headingRef.current)?.focus();
      }
      onChanged();
    } catch (e) {
      notify(t('launchCalendar.actionFailed', { reason: reason(errorCode(e)) }), 'error');
    } finally {
      markBusy(field.id, false);
    }
  };

  return (
    <section className="lc-fields-page" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} ref={headingRef} tabIndex={-1}>
        {f('title')}
      </h2>
      <p className="muted">{f('intro')}</p>
      <div className="lc-toolbar">
        <button
          ref={addRef}
          type="button"
          className="btn"
          aria-disabled={full || undefined}
          aria-describedby={full ? `${id}-limit` : undefined}
          onClick={() => {
            if (!full) setEditing({ field: null });
          }}
        >
          {f('add')}
        </button>
        {full && (
          <span id={`${id}-limit`} className="muted">
            {f('limit', { max: MAX_FIELDS })}
          </span>
        )}
      </div>
      {fields.length === 0 ? (
        <p className="muted">{f('empty')}</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table lc-fields">
            <caption>{f('caption')}</caption>
            <thead>
              <tr>
                {(['name', 'type', 'options', 'shown', 'actions'] as const).map((c) => (
                  <th key={c} scope="col">
                    {f(`cols.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fields.map((field) => (
                <tr key={field.id} data-testid="lc-field-row" data-field-id={field.id}>
                  <th scope="row">{field.name}</th>
                  <td>{f(`types.${field.type}`)}</td>
                  <td>{field.type === 'select' ? field.options.join(', ') : t('launchCalendar.none')}</td>
                  <td>{field.hidden ? f('hidden') : f('visible')}</td>
                  <td>
                    <button type="button" className="btn btn-ghost" aria-label={f('editLabel', { name: field.name })} onClick={() => setEditing({ field })}>
                      {f('edit')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost lc-danger"
                      data-delete-id={field.id}
                      aria-label={f('deleteLabel', { name: field.name })}
                      aria-disabled={busy.has(field.id) || undefined}
                      onClick={() => {
                        if (!busyRef.current.has(field.id)) setDeleting(field);
                      }}
                    >
                      {f('delete')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && <FieldDialog field={editing.field} cards={cards} onSave={save(editing.field)} onClose={() => setEditing(null)} />}
      {deleting && (
        <Dialog title={f('deleteTitle', { name: deleting.name })} onClose={() => setDeleting(null)} testId="lc-field-delete">
          <p>{f('confirmDelete', { count: cardsWithValue(deleting, cards) })}</p>
          <div className="lc-dialog-actions">
            <button
              type="button"
              className="btn lc-danger"
              onClick={() => {
                const target = deleting;
                // 대화상자를 닫으면 포커스는 그 필드의 삭제 버튼으로 돌아가고, 지우는 동안 그 버튼만 잠긴다.
                setDeleting(null);
                void remove(target);
              }}
            >
              {f('deleteConfirmButton')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>
              {t('launchCalendar.close')}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
