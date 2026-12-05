import { useI18n } from '@shared/i18n/I18nProvider';
import { GRAPH_NODES, graphStates, type Agent, type AgentStatus, type Turn } from '../domain';
import { useAgentName } from './labels';

/** 지시 → 라우터 → 대상 → 역할 배정 → 사람 승인 → 실행 → 결과. 마지막 턴 기준 노드 상태(글자로도 표시). */
export function OrchestrationGraph({ turn, agents, statuses }: { turn: Turn | null; agents: Agent[]; statuses: Record<string, AgentStatus> }) {
  const { t, loc } = useI18n();
  const name = useAgentName();
  const states = graphStates(turn);
  return (
    <section className="ao-graph-wrap panel" aria-labelledby="ao-graph-h">
      <h2 id="ao-graph-h">{t('agentOffice.graphTitle')}</h2>
      <ol className="ao-graph">
        {GRAPH_NODES.map((n) => (
          <li key={n} data-testid="ao-graph-node" data-node={n} data-state={states[n]}>
            <span className="ao-graph-name">{t(`agentOffice.graph.${n}`)}</span>
            <small className="muted">{t(`agentOffice.graph.state.${states[n]}`)}</small>
            {n === 'project' && turn?.project && <span className="ao-graph-detail">{loc(turn.project.title)}</span>}
            {n === 'agents' && (
              <ul className="ao-graph-agents">
                {agents.map((a) => (
                  <li key={a.id} data-status={statuses[a.id] ?? 'idle'}>
                    {name(a)}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
