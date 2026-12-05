// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { agentStatuses, type RunRecord, type Turn } from '../domain';
import { OrchestrationGraph } from '../src/OrchestrationGraph';
import { PixelOffice, SPRITE } from '../src/PixelOffice';
import { AGENTS, makeTurn } from './helpers';

const wrap = (ui: ReactElement) => render(<I18nProvider>{ui}</I18nProvider>);
const graphRow = () => screen.getAllByTestId('ao-graph-node').map((li) => `${li.getAttribute('data-node')}:${li.getAttribute('data-state')}`);

describe('PixelOffice', () => {
  it('자리 순서대로 에이전트 이름과 상태를 글자로도 보인다', () => {
    wrap(<PixelOffice agents={AGENTS} statuses={agentStatuses(AGENTS, makeTurn(), null)} />);
    expect(screen.getAllByTestId('ao-agent').map((li) => li.textContent)).toEqual(['분석 A승인 대기', '구현 B승인 대기', 'QA C승인 대기', '보고 D승인 대기']);
    expect(screen.getByRole('img', { name: '에이전트 4명의 자리와 상태' })).toBeTruthy();
  });
  it('실행 중 단계의 담당자는 작업 중, SVG 그룹에도 상태가 붙고 스프라이트는 에이전트당 44칸', () => {
    const turn: Turn = makeTurn({ status: 'running' });
    const { container } = wrap(<PixelOffice agents={AGENTS} statuses={agentStatuses(AGENTS, turn, { jobId: 'turn-001-step-2', status: 'running', attempts: 0 })} />);
    expect(screen.getAllByTestId('ao-agent')[1].getAttribute('data-status')).toBe('working');
    expect(container.querySelectorAll('g.ao-agent[data-status=working]')).toHaveLength(1);
    expect(SPRITE.join('').replace(/\./g, '')).toHaveLength(44);
    expect(container.querySelectorAll('g.ao-agent .ao-sprite rect')).toHaveLength(4 * 44);
  });
});

describe('OrchestrationGraph', () => {
  it('지시 전에는 모든 노드가 대기', () => {
    wrap(<OrchestrationGraph turn={null} agents={AGENTS} statuses={agentStatuses(AGENTS, null, null)} />);
    expect(graphRow()).toEqual([
      'instruction:pending', 'router:pending', 'project:pending', 'agents:pending', 'approval:pending', 'execution:pending', 'result:pending',
    ]);
  });
  it('승인 대기: 사람 승인이 진행 중이고 대상 프로젝트 이름과 배정된 에이전트를 보인다', () => {
    const turn = makeTurn();
    wrap(<OrchestrationGraph turn={turn} agents={AGENTS} statuses={agentStatuses(AGENTS, turn, null)} />);
    expect(graphRow()[4]).toBe('approval:active');
    expect(screen.getByText('일정 보드')).toBeTruthy();
    expect(screen.getByText('QA C').getAttribute('data-status')).toBe('waiting');
  });
  it('실패한 실행은 실행 노드를 실패로 표시한다', () => {
    const run: RunRecord = { runSeq: 2, status: 'failed', startedAt: '2026-07-01T09:00:00.000Z', steps: [] };
    const turn = makeTurn({ status: 'failed', runs: [run] });
    wrap(<OrchestrationGraph turn={turn} agents={AGENTS} statuses={agentStatuses(AGENTS, turn, null)} />);
    expect(graphRow()[5]).toBe('execution:failed');
  });
});
