import { useId } from 'react';
import { AiSimBadge, KindBadge } from '@shared/components/Badge';
import { useI18n } from '@shared/i18n/I18nProvider';
import { CAP_OPTIONS, canDraft, DRAFT_BATCH, sendQueue, type LeadsData, type Settings } from '../domain';

export type StepId = 'collect' | 'screen' | 'draft' | 'queue' | 'replies' | 'cleanup';
export const STEPS: readonly StepId[] = ['collect', 'screen', 'draft', 'queue', 'replies', 'cleanup'];

export interface PipelineBarProps {
  data: LeadsData;
  /** 다른 처리가 진행 중(버튼·설정은 aria-disabled 로 포커스를 남기고 누름을 무시). */
  busy: boolean;
  onStep: (step: StepId) => void;
  onSettings: (next: Settings) => void;
  onNextDay: () => void;
}

/** 단계별로 처리할 대상 수. */
export function stepCounts(data: LeadsData): Record<StepId, number> {
  const { leads } = data;
  return {
    collect: data.pendingPool,
    screen: leads.filter((l) => l.status === 'collected').length,
    draft: leads.filter((l) => l.status === 'ready' && canDraft(l)).length,
    queue: sendQueue(leads).length,
    replies: leads.filter((l) => l.status === 'sent' && !l.replyChecked).length,
    cleanup: leads.filter((l) => l.status === 'bounced').length,
  };
}

/**
 * 6단계 파이프라인 실행 버튼과 발송 설정(dry-run·일일 한도·가상 날짜).
 * 대상이 0건인 단계와 처리 중에는 `disabled` 대신 `aria-disabled` + 누름 무시: 단계가 마지막 대상을 처리해 비어도
 * 누른 버튼에 포커스가 남는다(disabled 면 포커스가 문서 본문으로 빠짐). 발송 큐는 대기 0건이어도 실행할 수 있다(결과가 이유를 말한다).
 */
export function PipelineBar({ data, busy, onStep, onSettings, onNextDay }: PipelineBarProps) {
  const { t } = useI18n();
  const uid = useId();
  const counts = stepCounts(data);
  const { settings } = data;
  const hint = (s: StepId) =>
    t(`partnerOutreach.steps.${s}.hint`, { count: counts[s], max: DRAFT_BATCH, used: data.sentToday, cap: settings.dailyCap });
  const busyProps = { 'aria-disabled': busy || undefined };
  const unlessBusy = (fn: () => void) => () => {
    if (!busy) fn();
  };
  return (
    <section className="po-pipeline panel" aria-labelledby={`${uid}-h`}>
      <h2 id={`${uid}-h`}>{t('partnerOutreach.steps.label')}</h2>
      <ol className="po-steps">
        {STEPS.map((s, i) => (
          <li key={s} className="po-step" data-step={s}>
            <span className="po-step-no" aria-hidden="true">
              {i + 1}
            </span>
            <div className="po-step-text">
              <b>{t(`partnerOutreach.steps.${s}.title`)}</b>
              {s === 'draft' && <AiSimBadge />}
              {s === 'queue' && <KindBadge kind="simulated" />}
              <p className="muted">{hint(s)}</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              aria-disabled={busy || (s !== 'queue' && counts[s] === 0) || undefined}
              onClick={() => {
                if (!busy && (s === 'queue' || counts[s] > 0)) onStep(s);
              }}
            >
              {t(`partnerOutreach.steps.${s}.run`)}
            </button>
          </li>
        ))}
      </ol>
      <fieldset className="po-settings">
        <legend>
          {t('partnerOutreach.settings.legend')} <KindBadge kind="simulated" />
        </legend>
        <label className="po-check">
          <input
            type="checkbox"
            checked={settings.dryRun}
            {...busyProps}
            onChange={(e) => {
              if (!busy) onSettings({ ...settings, dryRun: e.target.checked });
            }}
          />
          {t('partnerOutreach.settings.dryRun')}
        </label>
        <label className="po-cap">
          {t('partnerOutreach.settings.dailyCap')}
          <select
            value={settings.dailyCap}
            {...busyProps}
            onChange={(e) => {
              if (!busy) onSettings({ ...settings, dailyCap: Number(e.target.value) });
            }}
          >
            {CAP_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <span className="po-today" data-testid="po-today">{t('partnerOutreach.settings.today', { date: data.today, used: data.sentToday, cap: settings.dailyCap })}</span>
        <button type="button" className="btn btn-ghost" {...busyProps} onClick={unlessBusy(onNextDay)}>
          {t('partnerOutreach.settings.nextDay')}
        </button>
        <p className="muted po-notice">{t('partnerOutreach.settings.notice')}</p>
      </fieldset>
    </section>
  );
}
