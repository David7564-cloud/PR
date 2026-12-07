import { AiSimBadge } from '@shared/components/Badge';
import { DataTable, type Column } from '@shared/components/DataTable';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { Agent, LiveStep, RankedCandidate, Turn } from '../domain';
import { turnFocusId } from './focus';
import { textLang } from './labels';
import { PlanCard, type PlanCardProps } from './PlanCard';
import { Timeline } from './Timeline';

export interface TurnViewProps extends Omit<PlanCardProps, 'turn' | 'agents' | 'busy'> {
  turn: Turn;
  agents: Agent[];
  live: LiveStep | null;
  busy: boolean;
  isLast: boolean;
  /** 세션 안 순번(1부터). 턴 제목 "지시 n" 에 쓴다. */
  number?: number;
  onContinue: () => void;
}

function RouteCard({ turn }: { turn: Turn }) {
  const { t, loc } = useI18n();
  const top = turn.route.ranked.slice(0, 3);
  const selected = turn.route.ranked.find((r) => r.id === turn.route.selectedId);
  const num = (key: string, header: string, value: (r: RankedCandidate) => number): Column<RankedCandidate> => ({
    key, header, align: 'right', sortValue: value, render: value,
  });
  const columns: Column<RankedCandidate>[] = [
    { key: 'project', header: t('agentOffice.route.project'), sortValue: (r) => loc(r.title), render: (r) => loc(r.title) },
    num('score', t('agentOffice.route.score'), (r) => r.score),
    num('keyword', t('agentOffice.route.keyword'), (r) => r.breakdown.keyword),
    num('category', t('agentOffice.route.category'), (r) => r.breakdown.category),
    num('stack', t('agentOffice.route.stack'), (r) => r.breakdown.stack),
    num('context', t('agentOffice.route.context'), (r) => r.breakdown.context),
    {
      key: 'matched',
      header: t('agentOffice.route.matched'),
      render: (r) => {
        if (r.matched.length === 0) return '-';
        const words = r.matched.join(', ');
        return <span lang={textLang(words)}>{words}</span>;
      },
    },
  ];
  return (
    <div className="ao-msg ao-msg-agent" data-testid="ao-route" data-selected-id={turn.route.selectedId ?? ''}>
      <p className="ao-msg-head">
        <strong>{t('agentOffice.chat.router')}</strong> <AiSimBadge />
      </p>
      <p>{selected ? t('agentOffice.route.selected', { title: loc(selected.title) }) : t('agentOffice.route.noMatch')}</p>
      {top.length > 0 && (
        <div className="ao-table">
          <DataTable
            caption={t('agentOffice.route.caption', { count: top.length })}
            columns={columns}
            rows={top}
            rowKey={(r) => r.id}
            initialSort={{ key: 'score', dir: 'desc' }}
          />
        </div>
      )}
    </div>
  );
}

function SummaryCard({ turn, onContinue }: { turn: Turn; onContinue?: () => void }) {
  const { t, loc } = useI18n();
  if (!turn.summary || !turn.project) return null;
  const { completed, total, outputs } = turn.summary;
  return (
    <div className="ao-msg ao-msg-agent ao-focusable" id={turnFocusId.summary(turn.id)} tabIndex={-1} data-testid="ao-summary">
      <p className="ao-msg-head">
        <strong>{t('agentOffice.summary.title')}</strong> <AiSimBadge />
      </p>
      <p>{t('agentOffice.summary.body', { project: loc(turn.project.title), completed, total })}</p>
      <ul className="ao-plan">
        {outputs.map((o, i) => (
          <li key={`${o.tool}-${i}`}>{t(`agentOffice.tools.${o.tool}`, o.vars)}</li>
        ))}
      </ul>
      {onContinue && (
        <div className="ao-actions">
          <button type="button" className="btn btn-ghost" onClick={onContinue}>
            {t('agentOffice.chat.continue')}
          </button>
        </div>
      )}
    </div>
  );
}

/** 지시 하나와 그 처리 과정(라우팅 → 계획·승인 → 실행 → 결과). */
export function TurnView({ turn, agents, live, busy, isLast, number = 1, onApprove, onReject, onEdit, onRun, onContinue }: TurnViewProps) {
  const { t } = useI18n();
  return (
    <article className="ao-turn" data-testid="ao-turn" data-turn-id={turn.id} data-status={turn.status} aria-labelledby={turnFocusId.heading(turn.id)}>
      <div className="ao-msg ao-msg-user">
        <div className="ao-msg-head">
          <h3 id={turnFocusId.heading(turn.id)} className="ao-turn-h ao-focusable" tabIndex={-1}>
            {t('agentOffice.chat.turnHeading', { n: number })}
          </h3>
          <small className="muted">{t(`agentOffice.turnStatus.${turn.status}`)}</small>
        </div>
        <p lang={textLang(turn.instruction)}>{turn.instruction}</p>
      </div>
      <RouteCard turn={turn} />
      <PlanCard turn={turn} agents={agents} busy={busy} onApprove={onApprove} onReject={onReject} onEdit={onEdit} onRun={onRun} />
      <Timeline turn={turn} agents={agents} live={live} />
      <SummaryCard turn={turn} onContinue={isLast ? onContinue : undefined} />
    </article>
  );
}
