import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { INSTRUCTION_MAX, validateInstruction, type SampleInstruction } from '../domain';

export interface ComposerProps {
  samples: SampleInstruction[];
  /** 보낸 지시가 반영되면 true. true 면 입력창을 비운다. */
  onSend: (text: string) => Promise<boolean>;
  blocked: boolean;
  continuing: boolean;
  inputRef: RefObject<HTMLTextAreaElement>;
}

/**
 * 지시 입력(Ctrl+Enter 보내기)과 예시 지시 칩. 예시는 입력창만 채운다(보내기는 사람이 누른다).
 * 보내는 중·막힘 상태의 버튼은 disabled 대신 aria-disabled(포커스 유지) + 클릭 무시, 동기 가드(busyRef)로 두 번 보내기를 막는다.
 */
export function Composer({ samples, onSend, blocked, continuing, inputRef }: ComposerProps) {
  const { t } = useI18n();
  const uid = useId();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const submit = async () => {
    if (blocked || busyRef.current) return;
    const v = validateInstruction({ instruction: text });
    if (!v.ok) {
      setError(v.errors.instruction ?? 'required');
      return;
    }
    setError(null);
    busyRef.current = true;
    setBusy(true);
    try {
      if (await onSend(v.value)) setText('');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };
  const describedBy = [continuing ? `${uid}-hint` : '', error ? `${uid}-err` : '', blocked ? `${uid}-blocked` : ''].filter(Boolean).join(' ') || undefined;

  return (
    <form className="ao-composer" onSubmit={onSubmit} noValidate>
      <label htmlFor={`${uid}-in`}>{t('agentOffice.chat.inputLabel')}</label>
      {continuing && (
        <p id={`${uid}-hint`} className="muted">
          {t('agentOffice.chat.continueHint')}
        </p>
      )}
      <textarea
        id={`${uid}-in`}
        ref={inputRef}
        rows={2}
        value={text}
        maxLength={INSTRUCTION_MAX}
        placeholder={t('agentOffice.chat.placeholder')}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      {error && (
        <p id={`${uid}-err`} className="ao-error" role="alert">
          {t(`agentOffice.errors.${error}`)}
        </p>
      )}
      {blocked && (
        <p id={`${uid}-blocked`} className="ao-warn">
          {t('agentOffice.chat.blocked')}
        </p>
      )}
      <div className="ao-composer-actions">
        <button type="submit" className="btn" aria-disabled={busy || blocked}>
          {busy ? t('agentOffice.chat.sending') : continuing ? t('agentOffice.chat.sendContinue') : t('agentOffice.chat.send')}
        </button>
      </div>
      <div className="ao-samples" role="group" aria-labelledby={`${uid}-samples`}>
        <span id={`${uid}-samples`} className="muted">
          {t('agentOffice.chat.samplesTitle')}
        </span>
        {samples.map((s) => {
          const label = t(`agentOffice.samples.${s.key}`, s.vars);
          return (
            <button
              key={s.key}
              type="button"
              className="ao-chip"
              data-sample={s.key}
              onClick={() => {
                setText(label);
                setError(null);
                inputRef.current?.focus();
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
    </form>
  );
}
