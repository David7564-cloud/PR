import { useId, useRef, useState, type FormEvent } from 'react';
import { Dialog } from '@shared/components/Dialog';
import { useI18n } from '@shared/i18n/I18nProvider';
import { validatePlanEdit, type Agent, type PlanEdit, type Turn } from '../domain';
import { useAgentName } from './labels';

export interface PlanEditorProps { turn: Turn; agents: Agent[]; onSubmit: (edit: PlanEdit) => Promise<boolean>; onCancel: () => void }

/**
 * 사람이 계획을 고친다: 라우팅 후보 중 다른 대상 고르기, 단계 빼기(최소 1단계).
 * 저장 중 버튼은 aria-disabled(포커스 유지) + 동기 가드. 저장이 실패하면 대화상자는 열린 채 포커스가 그대로 남는다.
 */
export function PlanEditor({ turn, agents, onSubmit, onCancel }: PlanEditorProps) {
  const { t, loc } = useI18n();
  const name = useAgentName();
  const uid = useId();
  const [projectId, setProjectId] = useState(turn.project?.id ?? turn.route.ranked[0]?.id ?? '');
  const [skip, setSkip] = useState<string[]>(() => turn.plan.filter((p) => p.skipped).map((p) => p.id));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const selected = turn.route.ranked.find((r) => r.id === projectId);
  const project = selected ? loc(selected.title) : '';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    const v = validatePlanEdit({ projectId, skip }, turn);
    if (!v.ok) {
      setError(v.errors.skip ?? v.errors.projectId ?? 'no-steps');
      return;
    }
    setError(null);
    busyRef.current = true;
    setBusy(true);
    try {
      await onSubmit(v.value);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const toggle = (id: string, include: boolean) => setSkip((cur) => (include ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <Dialog title={t('agentOffice.editor.title')} onClose={onCancel} testId="ao-plan-editor">
      <form className="ao-form" onSubmit={submit} noValidate>
        <div className="ao-field">
          <label htmlFor={`${uid}-project`}>{t('agentOffice.editor.project')}</label>
          <select id={`${uid}-project`} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {turn.route.ranked.map((r) => (
              <option key={r.id} value={r.id}>
                {loc(r.title)} · {r.score}
              </option>
            ))}
          </select>
        </div>
        <fieldset>
          <legend>{t('agentOffice.editor.steps')}</legend>
          {turn.plan.map((p) => {
            const agent = agents.find((a) => a.id === p.agentId);
            return (
              <label key={p.id} className="ao-check">
                <input type="checkbox" checked={!skip.includes(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} />
                <span>
                  {agent ? name(agent) : t(`agentOffice.roles.${p.role}`)} · {t(`agentOffice.tasks.${p.role}`, { project })}
                </span>
              </label>
            );
          })}
        </fieldset>
        {error && (
          <p className="ao-error" role="alert">
            {t(`agentOffice.editor.errors.${error}`)}
          </p>
        )}
        <div className="ao-form-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {t('agentOffice.editor.cancel')}
          </button>
          <button type="submit" className="btn" aria-disabled={busy}>
            {t('agentOffice.editor.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
