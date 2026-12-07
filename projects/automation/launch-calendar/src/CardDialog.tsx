import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Dialog } from '@shared/components/Dialog';
import { ErrorState, LoadingState } from '@shared/components/StatusViews';
import { toMockApiError } from '@shared/demo-kit/callApi';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { GENRES, REGIONS } from '@synthetic/names';
import {
  AGE_RATINGS, COLLABS, EDITABLE, GRADES, KINDS, SUPPORTS,
  type Card, type CardPatch, type EditableField, type FieldDef, type FieldError, type HistoryEntry, type Support,
} from '../domain';
import type { ScoreResult } from '../score';
import { HistoryList } from './HistoryList';
import { useLabels } from './labels';
import { useReason } from './reason';
import { ScorePanel } from './ScorePanel';

type TextKey = Exclude<EditableField, 'aliases' | 'supports'>;
const TEXT_KEYS = EDITABLE.filter((k): k is TextKey => k !== 'aliases' && k !== 'supports');
const NEW_DEFAULTS: Partial<Record<TextKey, string>> = { kind: 'release', collab: 'undecided' };
const SELECT_OPTIONS: Partial<Record<string, readonly string[]>> = {
  kind: KINDS, collab: COLLABS, country: ['', ...REGIONS], genre: ['', ...GENRES], grade: ['', ...GRADES], ageRating: ['', ...AGE_RATINGS],
};
const DATE_KEYS: readonly string[] = ['date', 'earlyDate'];
const FIELD_ERRORS: readonly string[] = ['required', 'too-long', 'invalid-date', 'invalid-value', 'too-many', 'unknown-field', 'duplicate', 'after-date'];

/** 폼 값(모두 글자). 별칭은 ", ", 지원 항목은 "," 로 잇는다. 사용자 정의는 `custom:<id>` 키이고 숨긴 필드는 뺀다. */
export function formValues(card: Card | null, fields: readonly FieldDef[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of TEXT_KEYS) out[k] = card ? String(card[k]) : (NEW_DEFAULTS[k] ?? '');
  out.aliases = card ? card.aliases.join(', ') : '';
  out.supports = card ? card.supports.join(',') : '';
  for (const f of fields) if (!f.hidden) out[`custom:${f.id}`] = card?.custom[f.id] ?? '';
  return out;
}

/** 저장할 패치. 있는 카드는 고친 칸 중 값이 달라진 것만, 새 카드는 빈 값이 아닌 칸 모두. 값은 앞뒤 공백을 지운다. */
export function formPatch(edits: Readonly<Record<string, string>>, card: Card | null, fields: readonly FieldDef[]): CardPatch {
  const base = formValues(card, fields);
  const values = { ...base, ...edits };
  const keys = Object.keys(values).filter((k) => (card ? k in edits && values[k].trim() !== base[k] : values[k].trim() !== ''));
  const out: Record<string, unknown> = {};
  const custom: Record<string, string> = {};
  for (const k of keys) {
    const v = values[k].trim();
    if (k.startsWith('custom:')) custom[k.slice('custom:'.length)] = v;
    else if (k === 'aliases') out.aliases = v.split(',').map((s) => s.trim()).filter((s) => s !== '');
    else if (k === 'supports') out.supports = v === '' ? [] : v.split(',');
    else out[k] = v;
  }
  if (Object.keys(custom).length > 0) out.custom = custom;
  return out as CardPatch;
}

/** VALIDATION 메시지(`키:코드,키:코드`)를 칸별 오류로. 키에 `:` 가 있을 수 있어 마지막 `:` 로 나눈다. 모르는 코드는 버린다. */
export function parseFieldErrors(message: string): Record<string, FieldError> {
  const out: Record<string, FieldError> = {};
  for (const part of message.split(',')) {
    const i = part.lastIndexOf(':');
    if (i <= 0) continue;
    const code = part.slice(i + 1);
    if (FIELD_ERRORS.includes(code)) out[part.slice(0, i)] = code as FieldError;
  }
  return out;
}

/** 필드 오류 문구의 i18n 키. 상품 ID·링크의 duplicate 는 '다른 카드가 쓰는 값' 문구(이름 중복 문구와 구분). */
export function fieldErrorKey(field: string, code: string): string {
  return code === 'duplicate' && (field === 'productId' || field === 'link') ? 'launchCalendar.errors.duplicateKey' : `launchCalendar.errors.${code}`;
}

export type DialogTab = 'info' | 'history' | 'score';

export interface CardDialogProps {
  /** null 이면 새 카드. */
  card: Card | null;
  fields: readonly FieldDef[];
  /** 저장 요청. 실패하면 MockApiError 를 던진다(입력 오류는 VALIDATION). 성공하면 대화상자를 닫는다. */
  onSave: (patch: CardPatch) => Promise<void>;
  /** 삭제 요청. true 면 닫는다. */
  onDelete: (card: Card) => Promise<boolean>;
  loadHistory: (cardId: string) => Promise<HistoryEntry[]>;
  /** AI 점수 계산(앱은 `POST /cards/:id/score`). */
  score: (cardId: string) => Promise<ScoreResult>;
  /** 대화상자를 닫지 않는 패치(점수 패널의 등급 적용). true 면 반영됨. */
  onPatch: (card: Card, patch: CardPatch) => Promise<boolean>;
  onClose: () => void;
  /** 담당 선택지(리스트와 같은 담당자 목록). 지금 담당이 목록에 없으면 그 값도 선택지로 남긴다. */
  managers?: readonly string[];
}

/** 카드 상세: 정보(폼)·변경 이력·AI 점수 탭. 새 카드는 정보 폼만 있다. */
export function CardDialog({ card, fields, onSave, onDelete, loadHistory, score, onPatch, onClose, managers = [] }: CardDialogProps) {
  const { t } = useI18n();
  const labels = useLabels();
  const reason = useReason();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [tab, setTab] = useState<DialogTab>('info');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, FieldError>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusyState] = useState(false);
  // 저장·삭제 중 표시. 버튼은 disabled 대신 aria-disabled 로 두어 포커스를 잃지 않고, 두 번 보내기는 이 값으로 막는다.
  const busyRef = useRef(false);
  const setBusy = (on: boolean) => {
    busyRef.current = on;
    setBusyState(on);
  };
  const tabs: DialogTab[] = card ? ['info', 'history', 'score'] : ['info'];
  const values = { ...formValues(card, fields), ...edits };
  // 담당은 리스트와 같은 담당자 목록에서 고른다. 저장된 담당이 목록에 없으면 말없이 지워지지 않게 선택지로 남긴다.
  const savedOwner = card?.owner ?? '';
  const ownerOptions = ['', ...managers, ...(savedOwner !== '' && !managers.includes(savedOwner) ? [savedOwner] : [])];
  // 점수는 저장된 카드로 계산한다. 저장하지 않은 고침이 있으면 점수 탭에 알린다.
  const unsaved = card !== null && Object.keys(formPatch(edits, card, fields)).length > 0;
  const history = useApi<HistoryEntry[] | null>(
    () => (tab === 'history' && card ? loadHistory(card.id) : Promise.resolve(null)),
    [tab, card?.id, card?.updatedAt],
  );

  // 오류가 새로 보이면 첫 오류 칸으로 포커스를 옮긴다.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  /** 고친 숫자 필드 중 브라우저가 읽을 수 없다고 알리거나(validity.badInput) 숫자로 읽을 수 없는 칸. InlineCell 과 같은 규칙. */
  const unreadableNumbers = (): string[] =>
    fields
      .filter((f) => !f.hidden && f.type === 'number')
      .map((f) => `custom:${f.id}`)
      .filter((key) => {
        if (!(key in edits)) return false;
        const el = document.getElementById(`${id}-f-${key}`) as HTMLInputElement | null;
        if (el?.validity?.badInput) return true;
        const raw = edits[key].trim();
        return raw !== '' && !Number.isFinite(Number(raw));
      });

  const save = async () => {
    if (busyRef.current) return;
    const bad = unreadableNumbers();
    if (bad.length > 0) {
      setFailure('');
      setErrors(Object.fromEntries(bad.map((k) => [k, 'invalid-value' as FieldError])));
      return;
    }
    const patch = formPatch(edits, card, fields);
    if (card && Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    setErrors({});
    setFailure('');
    try {
      await onSave(patch);
      onClose();
    } catch (e) {
      const err = toMockApiError(e);
      const all = err.code === 'VALIDATION' ? parseFieldErrors(err.message) : {};
      const shown = Object.fromEntries(Object.entries(all).filter(([k]) => k in values));
      setErrors(shown);
      if (Object.keys(shown).length === 0 || Object.keys(shown).length < Object.keys(all).length) {
        setFailure(t('launchCalendar.dialog.saveFailed', { reason: reason(err.code) }));
      }
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!card || busyRef.current) return;
    setBusy(true);
    if (await onDelete(card)) onClose();
    else setBusy(false);
  };

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = tabs.indexOf(tab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTab(tabs[next]);
    document.getElementById(`${id}-tab-${tabs[next]}`)?.focus();
  };

  const errorText = (errId: string, err: FieldError | undefined, key: string) =>
    err ? (
      <p id={errId} className="lc-field-error">
        {t(fieldErrorKey(key, err))}
      </p>
    ) : null;

  const textField = (key: string) => {
    const inputId = `${id}-f-${key}`;
    const err = errors[key];
    const errId = `${inputId}-err`;
    const hintId = key === 'aliases' ? `${inputId}-hint` : '';
    const describedBy = [hintId, err ? errId : ''].filter((s) => s !== '').join(' ') || undefined;
    const custom = key.startsWith('custom:') ? fields.find((f) => `custom:${f.id}` === key) : undefined;
    const options = custom ? (custom.type === 'select' ? ['', ...custom.options] : undefined) : key === 'owner' ? ownerOptions : SELECT_OPTIONS[key];
    const set = (v: string) => setEdits((prev) => ({ ...prev, [key]: v }));
    const aria = { 'aria-invalid': err ? true : undefined, 'aria-describedby': describedBy };
    let control: ReactNode;
    if (options) {
      control = (
        <select id={inputId} value={values[key]} onChange={(e) => set(e.target.value)} {...aria}>
          {options.map((o) => (
            <option key={o} value={o}>
              {o === '' ? t(key === 'owner' ? 'launchCalendar.dialog.ownerNone' : 'launchCalendar.dialog.noneOption') : custom || key === 'owner' ? o : labels.fieldValue(key, o)}
            </option>
          ))}
        </select>
      );
    } else if (key === 'note') {
      control = <textarea id={inputId} rows={3} value={values[key]} onChange={(e) => set(e.target.value)} {...aria} />;
    } else {
      const type = DATE_KEYS.includes(key) || custom?.type === 'date' ? 'date' : custom?.type === 'number' ? 'number' : 'text';
      control = <input id={inputId} type={type} value={values[key]} onChange={(e) => set(e.target.value)} {...aria} />;
    }
    return (
      <div key={key} className={`field lc-form-field${key === 'note' ? ' lc-form-wide' : ''}`}>
        <label htmlFor={inputId}>{labels.field(key, fields)}</label>
        {control}
        {hintId && (
          <p id={hintId} className="muted lc-hint">
            {t('launchCalendar.dialog.aliasesHint')}
          </p>
        )}
        {errorText(errId, err, key)}
      </div>
    );
  };

  const supportsField = () => {
    const err = errors.supports;
    const errId = `${id}-f-supports-err`;
    const current = values.supports === '' ? [] : values.supports.split(',');
    const toggle = (s: Support) => {
      const next = current.includes(s) ? current.filter((x) => x !== s) : [...current, s];
      setEdits((prev) => ({ ...prev, supports: SUPPORTS.filter((x) => next.includes(x)).join(',') }));
    };
    return (
      <fieldset key="supports" className="lc-form-field lc-form-wide" aria-describedby={err ? errId : undefined}>
        <legend>{labels.field('supports', fields)}</legend>
        {SUPPORTS.map((s) => (
          <label key={s} className="lc-check">
            <input type="checkbox" checked={current.includes(s)} onChange={() => toggle(s)} /> {labels.support(s)}
          </label>
        ))}
        {errorText(errId, err, 'supports')}
      </fieldset>
    );
  };

  const multi = tabs.length > 1;
  return (
    <Dialog title={card ? t('launchCalendar.dialog.title', { title: card.title }) : t('launchCalendar.dialog.newTitle')} onClose={onClose} testId="lc-card-dialog">
      {multi && (
        <div role="tablist" aria-label={t('launchCalendar.dialog.tabsLabel')} className="lc-tabs">
          {tabs.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`${id}-tab-${k}`}
              aria-selected={tab === k}
              aria-controls={`${id}-panel-${k}`}
              tabIndex={tab === k ? 0 : -1}
              onClick={() => setTab(k)}
              onKeyDown={onTabKey}
            >
              {t(`launchCalendar.dialog.tabs.${k}`)}
            </button>
          ))}
        </div>
      )}
      <div
        role={multi ? 'tabpanel' : undefined}
        id={`${id}-panel-info`}
        aria-labelledby={multi ? `${id}-tab-info` : undefined}
        tabIndex={multi ? 0 : undefined}
        hidden={tab !== 'info'}
      >
        <form
          ref={formRef}
          className="lc-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {card && <p className="muted">{t('launchCalendar.dialog.source', { source: labels.source(card.source) })}</p>}
          <div className="lc-form-grid">
            {EDITABLE.map((k) => (k === 'supports' ? supportsField() : textField(k)))}
            {fields.filter((f) => !f.hidden).map((f) => textField(`custom:${f.id}`))}
          </div>
          {failure && (
            <p role="alert" className="lc-form-failure">
              {failure}
            </p>
          )}
          <div className="lc-form-actions">
            <button type="submit" className="btn" aria-disabled={busy || undefined}>
              {t('launchCalendar.dialog.save')}
            </button>
            {card && (
              <button type="button" className="btn btn-ghost lc-danger" aria-disabled={busy || undefined} onClick={() => void remove()}>
                {t('launchCalendar.dialog.delete')}
              </button>
            )}
          </div>
        </form>
      </div>
      {card && (
        <div role="tabpanel" id={`${id}-panel-history`} aria-labelledby={`${id}-tab-history`} tabIndex={0} hidden={tab !== 'history'}>
          {tab === 'history' &&
            (history.status === 'error' ? (
              <ErrorState onRetry={history.retry} />
            ) : history.data ? (
              <HistoryList entries={history.data} fields={fields} caption={t('launchCalendar.history.captionCard', { title: card.title })} />
            ) : (
              <LoadingState />
            ))}
        </div>
      )}
      {card && (
        <div role="tabpanel" id={`${id}-panel-score`} aria-labelledby={`${id}-tab-score`} tabIndex={0} hidden={tab !== 'score'}>
          {unsaved && <p className="lc-hint lc-score-saved-only">{t('launchCalendar.dialog.scoreSavedOnly')}</p>}
          <ScorePanel card={card} score={score} onApply={(grade) => onPatch(card, { grade })} />
        </div>
      )}
      <div className="lc-dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          {t('launchCalendar.close')}
        </button>
      </div>
    </Dialog>
  );
}
