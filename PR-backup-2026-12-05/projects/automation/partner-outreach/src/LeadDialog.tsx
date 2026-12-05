import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { AiSimBadge } from '@shared/components/Badge';
import { Dialog } from '@shared/components/Dialog';
import { useI18n } from '@shared/i18n/I18nProvider';
import {
  CONTACT_EDITABLE, MAIL_LANGS, SKIPPABLE, validateContact, validateDraftEdit,
  type Contact, type DraftEdit, type FieldErrors, type Lead, type MailLang,
} from '../domain';
import { classifyMatch } from '../matching';

export interface LeadDialogProps {
  lead: Lead;
  /** 앱의 다른 처리가 진행 중(버튼은 aria-disabled + 누름 무시). */
  busy: boolean;
  onClose: () => void;
  /** 성공하면 true. 실패하면 false(대화상자·포커스는 그대로, 오류는 앱이 토스트로 알림). */
  onSaveContact: (contact: Contact) => Promise<boolean>;
  /** overwrite = 사람이 고친 초안을 버리고 다시 만듦(확인을 거친 뒤에만 true). */
  onDraft: (language: MailLang, overwrite?: boolean) => Promise<boolean>;
  onSaveDraft: (edit: DraftEdit) => Promise<boolean>;
  onApprove: () => Promise<boolean>;
  onSkip: () => Promise<boolean>;
}

type ActionKey = 'contact' | 'draft' | 'saveDraft' | 'approve' | 'skip';

/**
 * 동작별 처리 중 가드. 같은 동작을 끝나기 전에 다시 누르면 무시한다(두 번 승인 방지).
 * ref 로 동기 확인하고, 상태는 aria-disabled 표시용. 성공·실패와 관계없이 항상 풀린다.
 */
function usePending() {
  const inFlight = useRef(new Set<ActionKey>());
  const [pending, setPending] = useState<ReadonlySet<ActionKey>>(new Set());
  const run = async (key: ActionKey, task: () => Promise<unknown>): Promise<void> => {
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    setPending(new Set(inFlight.current));
    try {
      await task();
    } finally {
      inFlight.current.delete(key);
      setPending(new Set(inFlight.current));
    }
  };
  return { pending, run };
}

/** 처리 중 버튼 속성: 포커스를 남기려고 disabled 대신 aria-disabled. */
const lockedProps = (locked: boolean) => ({ 'aria-disabled': locked || undefined });

/** 후보 상세: 기본 정보 · 제외 매칭 결과 · 최소 연락처 · 초안(AI 시뮬레이션) 검토·수정·승인 · 제외(보류). */
export function LeadDialog(p: LeadDialogProps) {
  const { lead } = p;
  const { t } = useI18n();
  const { pending, run } = usePending();
  const locked = (key: ActionKey) => p.busy || pending.has(key);
  const statusRef = useRef<HTMLElement>(null);
  // 상태가 바뀌어 누른 버튼이 사라지면(승인·제외 뒤) 포커스가 문서 본문으로 빠진다. 그때는 바뀐 상태 칸으로 옮긴다.
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) statusRef.current?.focus();
  }, [lead.status]);
  return (
    <Dialog title={t('partnerOutreach.dialog.title', { name: lead.name })} onClose={p.onClose} testId="po-lead-dialog">
      <dl className="po-facts">
        <div>
          <dt>{t('partnerOutreach.dialog.source')}</dt>
          <dd>{t(`partnerOutreach.sources.${lead.source}`)}</dd>
        </div>
        <div>
          <dt>{t('partnerOutreach.dialog.region')}</dt>
          <dd>{t(`partnerOutreach.regions.${lead.region}`)}</dd>
        </div>
        <div>
          <dt>{t('partnerOutreach.dialog.type')}</dt>
          <dd>{t(`partnerOutreach.contentTypes.${lead.contentType}`)}</dd>
        </div>
        <div>
          <dt>{t('partnerOutreach.dialog.status')}</dt>
          <dd data-testid="po-dialog-status" data-status={lead.status} tabIndex={-1} ref={statusRef}>
            {t(`partnerOutreach.statuses.${lead.status}`)}
          </dd>
        </div>
        {lead.sendAttempts > 0 && (
          <div>
            <dt>{t('partnerOutreach.dialog.attemptsLabel')}</dt>
            <dd>
              {t('partnerOutreach.dialog.attempts', { count: lead.sendAttempts })}
              {lead.lastBounce ? ` · ${t(`partnerOutreach.bounce.${lead.lastBounce}`)}` : ''}
            </dd>
          </div>
        )}
      </dl>
      <MatchNote lead={lead} />
      <ContactForm lead={lead} locked={locked('contact')} onSave={(c) => run('contact', () => p.onSaveContact(c))} />
      <DraftEditor
        lead={lead}
        locked={locked}
        onDraft={(language, overwrite) => run('draft', () => (overwrite ? p.onDraft(language, true) : p.onDraft(language)))}
        onSaveDraft={(edit) => run('saveDraft', () => p.onSaveDraft(edit))}
        onApprove={() => run('approve', p.onApprove)}
      />
      <div className="po-form-actions">
        {SKIPPABLE.includes(lead.status) && (
          <button
            type="button"
            className="btn btn-ghost"
            {...lockedProps(locked('skip'))}
            onClick={() => {
              if (!locked('skip')) void run('skip', p.onSkip);
            }}
          >
            {t('partnerOutreach.dialog.skip')}
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={p.onClose}>
          {t('partnerOutreach.dialog.close')}
        </button>
      </div>
    </Dialog>
  );
}

function MatchNote({ lead }: { lead: Lead }) {
  const { t } = useI18n();
  const cls = classifyMatch(lead.match);
  let text: string;
  if (lead.excludedBy === 'manual') text = t('partnerOutreach.dialog.manualExcluded');
  else if (lead.status === 'collected') text = t('partnerOutreach.dialog.notScreened');
  else if (!lead.match) text = t('partnerOutreach.dialog.matchNone');
  else {
    const vars = { partner: lead.match.partnerName, score: Math.round(lead.match.score * 100), by: t(`partnerOutreach.dialog.by.${lead.match.by}`) };
    text = cls === 'exclude' ? t('partnerOutreach.dialog.matchExcluded', vars) : t('partnerOutreach.dialog.matchReview', vars);
  }
  return (
    <p className={cls === 'review' ? 'po-warn' : 'muted'} data-testid="po-match">
      {text}
    </p>
  );
}

function ContactForm({ lead, locked, onSave }: { lead: Lead; locked: boolean; onSave: (c: Contact) => Promise<void> }) {
  const { t } = useI18n();
  const uid = useId();
  const editable = CONTACT_EDITABLE.includes(lead.status);
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState(lead.contact?.email ?? '');
  const [language, setLanguage] = useState<MailLang>(lead.contact?.language ?? 'en');
  const [errors, setErrors] = useState<FieldErrors<'email' | 'language'>>({});
  useEffect(() => {
    setEmail(lead.contact?.email ?? '');
    setLanguage(lead.contact?.language ?? 'en');
  }, [lead.contact?.email, lead.contact?.language]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (locked) return;
    const v = validateContact({ email, language });
    // 반송으로 무효가 된 주소를 그대로 다시 저장하면 서버가 거부한다(email:unchanged). 보내기 전에 같은 이유를 칸 옆에 보인다.
    const errs: FieldErrors<'email' | 'language'> = v.ok
      ? lead.status === 'invalid' && v.value.email === lead.contact?.email
        ? { email: 'unchanged' }
        : {}
      : v.errors;
    if (!v.ok || errs.email) {
      setErrors(errs);
      if (errs.email) emailRef.current?.focus();
      return;
    }
    setErrors({});
    void onSave(v.value);
  };

  return (
    <section className="po-section" aria-labelledby={`${uid}-h`}>
      <h3 id={`${uid}-h`}>{t('partnerOutreach.dialog.contactTitle')}</h3>
      <p className="muted">{t('partnerOutreach.dialog.contactHint')}</p>
      {editable ? (
        <form className="po-form" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor={`${uid}-email`}>{t('partnerOutreach.dialog.email')}</label>
            <input
              ref={emailRef}
              id={`${uid}-email`}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? `${uid}-email-err` : undefined}
            />
            {errors.email && (
              <p id={`${uid}-email-err`} className="po-error" role="alert">
                {t(`partnerOutreach.errors.${errors.email}`)}
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor={`${uid}-lang`}>{t('partnerOutreach.dialog.language')}</label>
            <select id={`${uid}-lang`} value={language} onChange={(e) => setLanguage(e.target.value as MailLang)}>
              {MAIL_LANGS.map((l) => (
                <option key={l} value={l}>
                  {t(`partnerOutreach.langs.${l}`)}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-ghost" {...lockedProps(locked)}>
            {t('partnerOutreach.dialog.saveContact')}
          </button>
        </form>
      ) : (
        <p>{lead.contact ? `${lead.contact.email} · ${t(`partnerOutreach.langs.${lead.contact.language}`)}` : t('partnerOutreach.dialog.noContact')}</p>
      )}
    </section>
  );
}

interface DraftEditorProps {
  lead: Lead;
  locked: (key: ActionKey) => boolean;
  onDraft: (language: MailLang, overwrite?: boolean) => Promise<void>;
  onSaveDraft: (edit: DraftEdit) => Promise<void>;
  onApprove: () => Promise<void>;
}

function DraftEditor({ lead, locked, onDraft, onSaveDraft, onApprove }: DraftEditorProps) {
  const { t } = useI18n();
  const uid = useId();
  const draft = lead.draft;
  const canGenerate = (lead.status === 'ready' || lead.status === 'drafted') && lead.contact !== null;
  const editable = lead.status === 'drafted';
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [language, setLanguage] = useState<MailLang>(draft?.language ?? lead.contact?.language ?? 'en');
  const [subject, setSubject] = useState(draft?.subject ?? '');
  const [body, setBody] = useState(draft?.body ?? '');
  const [errors, setErrors] = useState<FieldErrors<'subject' | 'body'>>({});
  useEffect(() => {
    setSubject(draft?.subject ?? '');
    setBody(draft?.body ?? '');
    setErrors({});
    if (draft) setLanguage(draft.language);
  }, [draft?.subject, draft?.body, draft?.language]);
  // 초안이 낡으면(메일 언어 변경) 다시 만들 언어를 새 연락처 언어로 맞춘다.
  useEffect(() => {
    if (draft?.stale && lead.contact) setLanguage(lead.contact.language);
  }, [draft?.stale, lead.contact?.language]);

  const dirty = draft !== null && (subject !== draft.subject || body !== draft.body);
  const stale = Boolean(draft?.stale);
  const generate = () => {
    if (locked('draft')) return;
    if (draft?.edited) {
      // 사람이 고친 초안은 확인을 받은 뒤에만 덮어쓴다(서버도 overwrite 없이는 거부).
      if (!window.confirm(t('partnerOutreach.dialog.confirmOverwrite'))) return;
      void onDraft(language, true);
      return;
    }
    // 아직 저장하지 않은 칸 수정도 다시 만들면 사라지므로 확인한다.
    if (dirty && !window.confirm(t('partnerOutreach.dialog.confirmDiscardLocal'))) return;
    void onDraft(language);
  };
  const save = () => {
    if (locked('saveDraft') || !dirty) return;
    const v = validateDraftEdit({ subject, body });
    if (!v.ok) {
      setErrors(v.errors);
      (v.errors.subject ? subjectRef : bodyRef).current?.focus();
      return;
    }
    setErrors({});
    void onSaveDraft(v.value);
  };
  const approve = () => {
    if (locked('approve')) return;
    void onApprove();
  };
  const err = (k: 'subject' | 'body') =>
    errors[k] && (
      <p id={`${uid}-${k}-err`} className="po-error" role="alert">
        {t(`partnerOutreach.errors.${errors[k]}`)}
      </p>
    );

  return (
    <section className="po-section" aria-labelledby={`${uid}-h`}>
      <h3 id={`${uid}-h`}>
        {t('partnerOutreach.dialog.draftTitle')} <AiSimBadge />
      </h3>
      <p className="muted">{t('partnerOutreach.dialog.draftHint')}</p>
      {!lead.contact && !draft && <p className="po-warn">{t('partnerOutreach.dialog.noContact')}</p>}
      {stale && <p className="po-warn">{t('partnerOutreach.dialog.staleDraft')}</p>}
      {canGenerate && (
        <div className="po-row">
          <div className="field">
            <label htmlFor={`${uid}-dlang`}>{t('partnerOutreach.dialog.draftLanguage')}</label>
            <select id={`${uid}-dlang`} value={language} onChange={(e) => setLanguage(e.target.value as MailLang)}>
              {MAIL_LANGS.map((l) => (
                <option key={l} value={l}>
                  {t(`partnerOutreach.langs.${l}`)}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn" {...lockedProps(locked('draft'))} onClick={generate}>
            {draft ? t('partnerOutreach.dialog.regenerate') : t('partnerOutreach.dialog.generate')}
          </button>
        </div>
      )}
      {draft && (
        <div className="po-draft" data-testid="po-draft">
          {draft.edited && <span className="badge">{t('partnerOutreach.dialog.edited')}</span>}
          <div className="field">
            <label htmlFor={`${uid}-subject`}>{t('partnerOutreach.dialog.subject')}</label>
            <input
              ref={subjectRef}
              id={`${uid}-subject`}
              lang={draft.language}
              value={subject}
              readOnly={!editable}
              onChange={(e) => setSubject(e.target.value)}
              aria-invalid={Boolean(errors.subject)}
              aria-describedby={errors.subject ? `${uid}-subject-err` : undefined}
            />
            {err('subject')}
          </div>
          <div className="field">
            <label htmlFor={`${uid}-body`}>{t('partnerOutreach.dialog.body')}</label>
            <textarea
              ref={bodyRef}
              id={`${uid}-body`}
              lang={draft.language}
              rows={9}
              value={body}
              readOnly={!editable}
              onChange={(e) => setBody(e.target.value)}
              aria-invalid={Boolean(errors.body)}
              aria-describedby={errors.body ? `${uid}-body-err` : undefined}
            />
            {err('body')}
          </div>
          {editable && (
            <div className="po-form-actions">
              {dirty && <p className="po-warn">{t('partnerOutreach.dialog.unsaved')}</p>}
              {/* 저장 뒤 바뀐 내용이 없어져도 포커스가 남도록 disabled 대신 aria-disabled + 누름 무시 */}
              <button type="button" className="btn btn-ghost" {...lockedProps(!dirty || locked('saveDraft'))} onClick={save}>
                {t('partnerOutreach.dialog.saveDraft')}
              </button>
              <button type="button" className="btn" disabled={dirty || stale} {...lockedProps(locked('approve'))} onClick={approve}>
                {t('partnerOutreach.dialog.approve')}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
