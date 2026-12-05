import { useId, useRef, useState, type FormEvent } from 'react';
import { errorCode } from '@shared/demo-kit/callApi';
import { GENRES } from '@synthetic/names';
import { APPLICATION_ERRORS, fill, type ApplicationError, type LandingContent } from '../content';
import { APPLICATION_FIELDS, validateApplication, type ApplicationField, type FieldErrors } from '../domain';
import { isRetryable } from './reason';

export interface ApplyValues { company: string; contact: string; email: string; contentType: string; message: string; consent: boolean }
const EMPTY: ApplyValues = { company: '', contact: '', email: '', contentType: '', message: '', consent: false };

type Status = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; id: string } | { kind: 'failed'; retryable: boolean };

export interface ApplyFormProps {
  c: LandingContent['form'];
  /** 신청서를 저장하고 접수 번호를 돌려준다. 실패하면 throw(Mock API 오류면 코드로 다시 시도 여부를 정한다). */
  onSubmit: (values: ApplyValues) => Promise<string>;
}

/** 서버 VALIDATION 메시지(`field:code,...`)에서 폼 칸 오류만 고른다. 칸이 아닌 오류(visit·ref·lang)는 빈 결과. */
function fieldErrorsFrom(message: string): FieldErrors {
  const out: FieldErrors = {};
  for (const part of message.split(',')) {
    const [field, code] = part.split(':');
    if ((APPLICATION_FIELDS as readonly string[]).includes(field) && (APPLICATION_ERRORS as readonly string[]).includes(code)) {
      out[field as ApplicationField] = code as ApplicationError;
    }
  }
  return out;
}

/**
 * 파트너 신청 폼. 검증은 domain.validateApplication(서버 핸들러와 같은 규칙). 전송 없음, 브라우저 저장만(저장 위치를 폼 앞에 고지).
 * 검증 오류는 칸마다 role=alert + 첫 오류 칸으로 포커스. 저장 중에는 버튼 aria-disabled + 동기 가드(두 번 보내기 방지).
 * 결과는 늘 있는 상태 영역(role=status) 하나로 알린다. 다시 해도 같은 결과인 실패에는 "다시 시도" 를 두지 않는다.
 */
export function ApplyForm({ c, onSubmit }: ApplyFormProps) {
  const [values, setValues] = useState<ApplyValues>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const saving = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const ids = useId();
  const set = <K extends keyof ApplyValues>(k: K, v: ApplyValues[K]) => setValues((s) => ({ ...s, [k]: v }));

  const showErrors = (errs: FieldErrors) => {
    setErrors(errs);
    const first = APPLICATION_FIELDS.find((f) => errs[f]);
    // 오류 문구가 그려진 뒤 첫 오류 칸으로(aria-describedby 로 문구를 함께 읽는다).
    if (first) queueMicrotask(() => formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus());
  };

  const save = async () => {
    if (saving.current) return;
    const v = validateApplication(values);
    if (!v.ok) {
      showErrors(v.errors);
      setStatus({ kind: 'idle' });
      return;
    }
    saving.current = true;
    setErrors({});
    setStatus({ kind: 'saving' });
    try {
      const id = await onSubmit(values);
      setValues(EMPTY);
      setStatus({ kind: 'saved', id });
    } catch (e) {
      const code = errorCode(e);
      const fields = code === 'VALIDATION' && e instanceof Error ? fieldErrorsFrom(e.message) : {};
      if (Object.keys(fields).length > 0) {
        showErrors(fields);
        setStatus({ kind: 'idle' });
      } else setStatus({ kind: 'failed', retryable: isRetryable(code) });
    } finally {
      saving.current = false;
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save();
  };

  const errId = (f: ApplicationField) => `${ids}-err-${f}`;
  const err = (f: ApplicationField) =>
    errors[f] ? (
      <p id={errId(f)} className="pl-error" role="alert">
        {c.errors[errors[f]!]}
      </p>
    ) : null;
  const aria = (f: ApplicationField) => (errors[f] ? { 'aria-invalid': true, 'aria-describedby': errId(f) } : {});
  const busy = status.kind === 'saving';

  return (
    <section id="pl-apply" className="pl-apply panel" aria-labelledby={`${ids}-title`}>
      <h4 id={`${ids}-title`}>{c.title}</h4>
      <p className="muted">{c.intro}</p>
      <p className="pl-local-notice" role="note">
        {c.localNotice}
      </p>
      <form className="pl-form" onSubmit={submit} noValidate ref={formRef}>
        <label>
          {c.company}
          <input name="company" value={values.company} onChange={(e) => set('company', e.target.value)} {...aria('company')} />
        </label>
        {err('company')}
        <label>
          {c.contact}
          <input name="contact" value={values.contact} onChange={(e) => set('contact', e.target.value)} {...aria('contact')} />
        </label>
        {err('contact')}
        <label>
          {c.email}
          <input name="email" type="email" inputMode="email" value={values.email} onChange={(e) => set('email', e.target.value)} {...aria('email')} />
        </label>
        <p className="muted pl-small">{c.emailHint}</p>
        {err('email')}
        <label>
          {c.contentType}
          <select name="contentType" value={values.contentType} onChange={(e) => set('contentType', e.target.value)} {...aria('contentType')}>
            <option value="">{c.choose}</option>
            {GENRES.map((g) => (
              <option key={g} value={g}>
                {c.contentTypes[g]}
              </option>
            ))}
          </select>
        </label>
        {err('contentType')}
        <label>
          {c.message}
          <textarea name="message" rows={3} value={values.message} onChange={(e) => set('message', e.target.value)} {...aria('message')} />
        </label>
        {err('message')}
        <label className="pl-check">
          <input name="consent" type="checkbox" checked={values.consent} onChange={(e) => set('consent', e.target.checked)} {...aria('consent')} />
          {c.consent}
        </label>
        {err('consent')}
        <div className="pl-actions">
          <button type="submit" className="btn" aria-disabled={busy || undefined}>
            {busy ? c.submitting : c.submit}
          </button>
        </div>
      </form>
      <div role="status" aria-live="polite" data-testid="pl-apply-status">
        {status.kind === 'saved' && <p className="pl-ok">{fill(c.success, { id: status.id })}</p>}
        {status.kind === 'failed' &&
          (status.retryable ? (
            <div className="pl-failed">
              <p>{c.failure}</p>
              <button type="button" className="btn btn-ghost" onClick={() => void save()}>
                {c.retry}
              </button>
            </div>
          ) : (
            <p className="pl-failed">{c.failureFinal}</p>
          ))}
      </div>
    </section>
  );
}
