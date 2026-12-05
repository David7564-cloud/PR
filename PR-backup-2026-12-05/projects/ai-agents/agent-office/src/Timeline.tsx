import type { JobStatus } from '@shared/engine/job-runner';
import { useI18n } from '@shared/i18n/I18nProvider';
import { jobIdOf, type Agent, type LiveStep, type Turn } from '../domain';
import { turnFocusId } from './focus';
import { useAgentName } from './labels';
import { useReason } from './reason';

const LIVE: readonly JobStatus[] = ['queued', 'running', 'retrying'];

/** 마지막 실행의 단계별 가상 도구 호출. 진행 중인 단계에는 JobRunner 의 실시간 상태를 덧씌운다. */
export function Timeline({ turn, agents, live }: { turn: Turn; agents: Agent[]; live: LiveStep | null }) {
  const { t } = useI18n();
  const name = useAgentName();
  const reason = useReason();
  const run = turn.runs[turn.runs.length - 1];
  if (!run) return null;
  // 화면 읽기용 진행 알림(항상 있는 영역, 글자만 바뀜): 지금 단계 담당자·도구·상태·시도 번호.
  // 실행·대기열 중에는 지금 하고 있는 시도 번호(끝난 시도 + 1), 재시도 대기에는 끝난 시도 수.
  const liveStep = live && LIVE.includes(live.status) ? turn.plan.find((p) => jobIdOf(turn.id, p.id) === live.jobId) : undefined;
  const liveAgent = liveStep ? agents.find((a) => a.id === liveStep.agentId) : undefined;
  const liveText =
    live && liveStep
      ? [
          liveAgent ? name(liveAgent) : t(`agentOffice.roles.${liveStep.role}`),
          liveStep.tool,
          t(`agentOffice.stepStatus.${live.status}`),
          t('agentOffice.run.attempts', { count: live.status === 'retrying' ? live.attempts : live.attempts + 1 }),
        ].join(' · ')
      : '';
  return (
    <div className="ao-msg ao-msg-agent ao-focusable" id={turnFocusId.timeline(turn.id)} tabIndex={-1} data-testid="ao-timeline" data-run-status={run.status}>
      <p className="ao-msg-head">
        <strong>{t('agentOffice.run.timeline')}</strong>
        {turn.runs.length > 1 && <small className="muted">{t('agentOffice.run.previousRuns', { count: turn.runs.length - 1 })}</small>}
      </p>
      <p className="sr-only" role="status" aria-live="polite" data-testid="ao-run-live">
        {liveText}
      </p>
      <ol className="ao-steps">
        {run.steps.map((rec) => {
          const step = turn.plan.find((p) => p.id === rec.stepId);
          if (!step) return null;
          const agent = agents.find((a) => a.id === step.agentId);
          const liveHere = live !== null && live.jobId === jobIdOf(turn.id, rec.stepId) && LIVE.includes(live.status) ? live : null;
          const status = liveHere ? liveHere.status : rec.status;
          const attempts = Math.max(rec.attempts, liveHere ? liveHere.attempts : 0);
          return (
            <li key={rec.stepId} data-testid="ao-step" data-step-id={rec.stepId} data-status={status}>
              <span>{agent ? name(agent) : t(`agentOffice.roles.${step.role}`)}</span>
              <code className="ao-call">
                {step.tool}({turn.project?.id ?? ''})
              </code>
              <span className={`ao-step-${status}`}>{t(`agentOffice.stepStatus.${status}`)}</span>
              {attempts > 0 && <small className="muted">{t('agentOffice.run.attempts', { count: attempts })}</small>}
              {rec.output && (
                <p className="ao-output">
                  {t(`agentOffice.tools.${rec.output.tool}`, rec.output.vars)} <span className="ao-sim">{t('agentOffice.run.simulatedCall')}</span>
                </p>
              )}
              {status === 'failed' && rec.error && <p className="ao-error">{reason(rec.error)}</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
