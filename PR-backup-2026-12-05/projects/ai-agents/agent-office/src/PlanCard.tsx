import { AiSimBadge } from '@shared/components/Badge';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { Agent, Turn } from '../domain';
import { turnFocusId } from './focus';
import { useAgentName } from './labels';

export interface PlanCardProps {
  turn: Turn;
  agents: Agent[];
  busy: boolean;
  onApprove: (turn: Turn) => void;
  onReject: (turn: Turn) => void;
  onEdit: (turn: Turn) => void;
  onRun: (turn: Turn) => void;
}

/**
 * 실행 계획과 사람 승인 게이트(결정 A4). 승인 전에는 실행 버튼이 없다.
 * 처리 중에는 버튼을 disabled 대신 aria-disabled(포커스 유지)로 두고 클릭을 무시한다.
 */
export function PlanCard({ turn, agents, busy, onApprove, onReject, onEdit, onRun }: PlanCardProps) {
  const { t, loc } = useI18n();
  const name = useAgentName();
  if (!turn.project) return null;
  const project = loc(turn.project.title);
  const canRun = turn.status === 'approved' || turn.status === 'failed' || (turn.status === 'running' && !busy);
  const guarded = (fn: (turn: Turn) => void) => () => {
    if (!busy) fn(turn);
  };
  return (
    <div className="ao-msg ao-msg-agent" data-testid="ao-plan">
      <p className="ao-msg-head">
        <strong>{t('agentOffice.plan.title')}</strong> <AiSimBadge />
        {turn.edited && <span className="badge">{t('agentOffice.plan.editedTag')}</span>}
      </p>
      <ol className="ao-plan">
        {turn.plan.map((p) => {
          const agent = agents.find((a) => a.id === p.agentId);
          return (
            <li key={p.id} data-step-id={p.id} data-skipped={p.skipped ? 'true' : undefined} className={p.skipped ? 'is-skipped' : undefined}>
              <span>
                {agent ? name(agent) : t(`agentOffice.roles.${p.role}`)} · {t(`agentOffice.tasks.${p.role}`, { project })}
              </span>{' '}
              <code>{p.tool}</code>
              {p.skipped && <small className="muted"> {t('agentOffice.plan.skipped')}</small>}
            </li>
          );
        })}
      </ol>
      {turn.status === 'planned' && (
        <>
          <p className="muted">{t('agentOffice.plan.pendingHint')}</p>
          <div className="ao-actions" role="group" aria-label={t('agentOffice.plan.gateLabel')}>
            <button type="button" className="btn" aria-disabled={busy} onClick={guarded(onApprove)}>
              {t('agentOffice.plan.approve')}
            </button>
            <button type="button" className="btn btn-ghost" aria-disabled={busy} onClick={guarded(onEdit)}>
              {t('agentOffice.plan.edit')}
            </button>
            <button type="button" className="btn btn-ghost" aria-disabled={busy} onClick={guarded(onReject)}>
              {t('agentOffice.plan.reject')}
            </button>
          </div>
        </>
      )}
      {turn.status === 'rejected' && <p className="muted">{t('agentOffice.plan.rejectedNote')}</p>}
      {canRun && (
        <div className="ao-actions">
          <button type="button" id={turnFocusId.run(turn.id)} className="btn" aria-disabled={busy} onClick={guarded(onRun)}>
            {turn.status === 'approved' ? t('agentOffice.run.start') : t('agentOffice.run.rerun')}
          </button>
        </div>
      )}
    </div>
  );
}
