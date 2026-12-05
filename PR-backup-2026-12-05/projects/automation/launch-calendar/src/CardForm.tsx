import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Dialog } from '@shared/components/Dialog';
import { useI18n } from '@shared/i18n/I18nProvider';
import { GENRES } from '@synthetic/names';
import { STAGES } from '@synthetic/world';
import { validateCardInput, type Card, type CardField, type CardInput, type FieldErrors } from '../domain';
import { useLabels } from './labels';

type FormState = Record<CardField, string>;
const fromCard = (c: Card): FormState => ({ title: c.title, partner: c.partner, contentType: c.contentType, stage: c.stage, date: c.date, owner: c.owner, note: c.note });

/** 선택지 목록에 현재 값이 없으면(예: 사전에 없는 유형) 원래 값을 선택지로 덧붙인다. */
const withCurrent = (list: readonly string[], current: string): string[] => (current && !list.includes(current) ? [...list, current] : [...list]);

export interface CardFormProps {
  initial: Card | null;
  /** BoardData.today(합성 세계의 오늘). 새 카드의 기본 날짜. */
  today: string;
  managers: string[];
  partners: string[];
  /** true 를 돌려주면 부모가 폼을 닫는다. */
  onSubmit: (input: CardInput) => Promise<boolean>;
  onCancel: () => void;
}

/** 카드 등록·수정 폼. 서버와 같은 validateCardInput 으로 먼저 검사하고, 오류는 필드 옆에 번역된 문구로 보인다. */
export function CardForm({ initial, today, managers, partners, onSubmit, onCancel }: CardFormProps) {
  const { t } = useI18n();
  const labels = useLabels();
  const uid = useId();
  const [form, setForm] = useState<FormState>(() =>
    initial ? fromCard(initial) : { title: '', partner: '', contentType: '', stage: 'discovery', date: today, owner: '', note: '' },
  );
  const [errors, setErrors] = useState<FieldErrors<CardField>>({});
  // 저장 중 표시. 버튼을 disabled 로 만들면 포커스가 본문으로 빠지므로 aria-disabled + 동기 가드(busyRef)를 쓴다.
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const set = (k: CardField) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    const v = validateCardInput(form);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    busyRef.current = true;
    setBusy(true);
    try {
      await onSubmit(v.value);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const field = (k: CardField, control: (id: string, describedBy: string | undefined) => ReactNode) => {
    const id = `${uid}-${k}`;
    const err = errors[k];
    return (
      <div className="field">
        <label htmlFor={id}>{t(`launchCalendar.form.${k}`)}</label>
        {control(id, err ? `${id}-err` : undefined)}
        {err && (
          <p id={`${id}-err`} className="lc-error">
            {t(`launchCalendar.errors.${err}`)}
          </p>
        )}
      </div>
    );
  };

  return (
    <Dialog title={initial ? t('launchCalendar.form.editTitle') : t('launchCalendar.form.createTitle')} onClose={onCancel} testId="lc-card-form">
      <form className="lc-form" onSubmit={submit} noValidate>
        {field('title', (id, d) => (
          <input id={id} value={form.title} onChange={set('title')} aria-invalid={Boolean(errors.title)} aria-describedby={d} />
        ))}
        {field('partner', (id, d) => (
          <>
            <input id={id} list={`${uid}-partners`} value={form.partner} onChange={set('partner')} aria-invalid={Boolean(errors.partner)} aria-describedby={d} />
            <datalist id={`${uid}-partners`}>
              {partners.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </>
        ))}
        {field('contentType', (id, d) => (
          <select id={id} value={form.contentType} onChange={set('contentType')} aria-invalid={Boolean(errors.contentType)} aria-describedby={d}>
            <option value="">{t('launchCalendar.form.none')}</option>
            {withCurrent(GENRES, form.contentType).map((g) => (
              <option key={g} value={g}>
                {labels.contentType(g)}
              </option>
            ))}
          </select>
        ))}
        {field('stage', (id, d) => (
          <select id={id} value={form.stage} onChange={set('stage')} aria-invalid={Boolean(errors.stage)} aria-describedby={d}>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {t(`launchCalendar.stages.${s}`)}
              </option>
            ))}
          </select>
        ))}
        {field('date', (id, d) => (
          <input id={id} type="date" value={form.date} onChange={set('date')} aria-invalid={Boolean(errors.date)} aria-describedby={d} />
        ))}
        {field('owner', (id, d) => (
          <select id={id} value={form.owner} onChange={set('owner')} aria-invalid={Boolean(errors.owner)} aria-describedby={d}>
            <option value="">{t('launchCalendar.form.none')}</option>
            {withCurrent(managers, form.owner).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ))}
        {field('note', (id, d) => (
          <textarea id={id} rows={3} value={form.note} onChange={set('note')} aria-invalid={Boolean(errors.note)} aria-describedby={d} />
        ))}
        <div className="lc-form-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {t('launchCalendar.form.cancel')}
          </button>
          <button type="submit" className="btn" aria-disabled={busy}>
            {t('launchCalendar.form.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
