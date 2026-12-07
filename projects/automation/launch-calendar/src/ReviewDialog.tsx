import { useEffect, useId, useRef, useState } from 'react';
import { AiSimBadge } from '@shared/components/Badge';
import { Dialog } from '@shared/components/Dialog';
import { toMockApiError } from '@shared/demo-kit/callApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { KINDS, LOW_CONFIDENCE, type ApprovalInput, type Card, type FieldDef, type FieldError, type InboxItem, type Kind, type PartnerRef } from '../domain';
import { findMatch, mergeCandidate, sourceTag, type Candidate } from '../merge';
import { fieldErrorKey, parseFieldErrors } from './CardDialog';
import { useLabels } from './labels';
import { useReason } from './reason';

type InputKey = Exclude<keyof ApprovalInput, 'kind'>;
const INPUT_KEYS: readonly InputKey[] = ['title', 'partner', 'date', 'productId', 'link'];
const FORM_KEYS: readonly string[] = ['kind', ...INPUT_KEYS];

/** 검토 폼의 처음 값: 추출에 성공했으면 그 값(종류를 모르면 null), 아니면 빈 값(종류도 모름 = null, "알 수 없음"). */
export function initialInput(item: InboxItem): ApprovalInput {
  const ex = item.extraction;
  if (ex?.ok) return { kind: ex.kind, title: ex.title, partner: ex.partner ?? '', date: ex.date, productId: ex.productId ?? '', link: ex.link ?? '' };
  return { kind: null, title: '', partner: '', date: '', productId: '', link: '' };
}

/** 승인하면 합칠 카드에 생기는 일. 서버 승인과 같은 규칙(빈칸 채움, 빈 국가는 파트너 국가)으로 계산한다. */
export function mergePreview(target: Card, c: Candidate, cards: readonly Card[], partners: readonly PartnerRef[]) {
  const { card, filled } = mergeCandidate(target, c, cards);
  const fills: string[] = [...filled];
  if (!card.country && partners.some((p) => p.name === card.partner && p.country)) fills.push('country');
  const alias = card.aliases.length > target.aliases.length ? card.aliases[card.aliases.length - 1] : null;
  const tag = card.note !== target.note ? sourceTag(c) : null;
  return { fills, alias, tag };
}

export interface ReviewDialogProps {
  item: InboxItem;
  /** 미리보기에 쓰는 지금 카드 목록. */
  cards: readonly Card[];
  fields: readonly FieldDef[];
  /** 파트너 국가(빈 국가 채움 미리보기용). 없으면 국가 채움을 미리 보이지 않는다. */
  partners?: readonly PartnerRef[];
  /** 승인 요청. 실패하면 MockApiError 를 던진다. 성공하면 닫는다. */
  onApprove: (input: ApprovalInput) => Promise<void>;
  onClose: () => void;
}

/** 자동수집 소식 검토: 사람이 값을 확인·수정하고, 승인하면 어떤 카드에 어떻게 반영되는지 미리 본다. */
export function ReviewDialog({ item, cards, fields, partners = [], onApprove, onClose }: ReviewDialogProps) {
  const { t } = useI18n();
  const labels = useLabels();
  const reason = useReason();
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [input, setInput] = useState<ApprovalInput>(() => initialInput(item));
  const [errors, setErrors] = useState<Record<string, FieldError>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  /** 누른 즉시 다시 누르기를 막는다(버튼은 aria-disabled 로 잠가 포커스를 남긴다). */
  const busyRef = useRef(false);
  const r = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.review.${key}`, vars);

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const candidate: Candidate = {
    kind: input.kind,
    title: input.title.trim(),
    partner: input.partner.trim(),
    date: input.date.trim(),
    productId: input.productId.trim(),
    link: input.link.trim(),
    source: item.source,
    feedDate: item.date,
  };
  const match = findMatch(candidate, cards);
  const target = match ? (cards.find((c) => c.id === match.cardId) ?? null) : null;
  const preview = target ? mergePreview(target, candidate, cards, partners) : null;
  const ex = item.extraction;

  const set = (key: InputKey, value: string) =>
    setInput((prev) => {
      const next = { ...prev };
      next[key] = value;
      return next;
    });

  const approve = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErrors({});
    setFailure('');
    try {
      await onApprove(input);
      onClose();
    } catch (e) {
      const err = toMockApiError(e);
      const all = err.code === 'VALIDATION' ? parseFieldErrors(err.message) : {};
      const shown = Object.fromEntries(Object.entries(all).filter(([k]) => FORM_KEYS.includes(k)));
      setErrors(shown);
      if (Object.keys(shown).length === 0 || Object.keys(shown).length < Object.keys(all).length) {
        setFailure(r('approveFailed', { reason: reason(err.code) }));
      }
      busyRef.current = false;
      setBusy(false);
    }
  };

  const errorText = (errId: string, err: FieldError | undefined, key: string) =>
    err ? (
      <p id={errId} className="lc-field-error">
        {t(fieldErrorKey(key, err))}
      </p>
    ) : null;

  const field = (key: InputKey) => {
    const inputId = `${id}-${key}`;
    const err = errors[key];
    const errId = `${inputId}-err`;
    return (
      <div key={key} className="field lc-form-field">
        <label htmlFor={inputId}>{labels.field(key, fields)}</label>
        <input
          id={inputId}
          type={key === 'date' ? 'date' : 'text'}
          value={input[key]}
          onChange={(e) => set(key, e.target.value)}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? errId : undefined}
        />
        {errorText(errId, err, key)}
      </div>
    );
  };

  return (
    <Dialog title={r('title')} onClose={onClose} testId="lc-review-dialog">
      <p className="muted">{r('sourceLine', { source: labels.source(item.source), date: item.date })}</p>
      <figure className="lc-quote">
        <figcaption className="muted">{r('original')}</figcaption>
        <blockquote>{item.text}</blockquote>
      </figure>
      {ex &&
        (ex.ok ? (
          <>
            <p>
              {r('confidence', { pct: Math.round(ex.confidence * 100) })} <AiSimBadge />
            </p>
            {ex.confidence < LOW_CONFIDENCE && <p className="lc-warn">{r('lowConfidence')}</p>}
          </>
        ) : (
          <p className="lc-warn">
            {r('failed', { reason: t(`launchCalendar.extractFail.${ex.reason}`) })} <AiSimBadge />
          </p>
        ))}
      <form
        ref={formRef}
        className="lc-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void approve();
        }}
      >
        <div className="lc-form-grid">
          <div className="field lc-form-field">
            <label htmlFor={`${id}-kind`}>{labels.field('kind', fields)}</label>
            <select
              id={`${id}-kind`}
              value={input.kind ?? ''}
              onChange={(e) => {
                const value = e.target.value;
                setInput((prev) => ({ ...prev, kind: value === '' ? null : (value as Kind) }));
              }}
              aria-invalid={errors.kind ? true : undefined}
              aria-describedby={errors.kind ? `${id}-kind-err` : undefined}
            >
              <option value="">{r('kindUnknown')}</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {labels.kind(k)}
                </option>
              ))}
            </select>
            {errorText(`${id}-kind-err`, errors.kind, 'kind')}
          </div>
          {INPUT_KEYS.map(field)}
        </div>
        <section className="lc-match panel" aria-labelledby={`${id}-match`}>
          <h3 id={`${id}-match`}>{r('matchTitle')}</h3>
          {match && preview ? (
            <>
              <p>{r('matchFound', { title: match.title, by: r(`by.${match.by}`) })}</p>
              <p>{preview.fills.length > 0 ? r('fills', { fields: preview.fills.map((f) => labels.field(f, fields)).join(', ') }) : r('fillsNone')}</p>
              {preview.alias !== null && <p>{r('aliasAdd', { alias: preview.alias })}</p>}
              {/* 메모에 저장하는 출처 표시는 언어와 무관한 원천 코드(sourceTag)다. 미리보기에서만 화면 언어의 원천 이름으로 보인다. */}
              {preview.tag !== null && <p>{r('noteAdd', { tag: `[${labels.source(candidate.source)} ${candidate.feedDate}]` })}</p>}
            </>
          ) : (
            <p>{r('noMatch')}</p>
          )}
        </section>
        {failure && (
          <p role="alert" className="lc-form-failure">
            {failure}
          </p>
        )}
        <div className="lc-form-actions">
          <button type="submit" className="btn" aria-disabled={busy || undefined}>
            {r('approve')}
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
