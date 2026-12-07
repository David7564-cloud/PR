// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { RunRecord, StepRecord, Turn } from '../domain';
import { PlanEditor } from '../src/PlanEditor';
import { TurnView, type TurnViewProps } from '../src/TurnView';
import { AGENTS, makeTurn } from './helpers';

function renderTurn(turn: Turn, over: Partial<TurnViewProps> = {}) {
  const props: TurnViewProps = {
    turn, agents: AGENTS, live: null, busy: false, isLast: true,
    onApprove: vi.fn(), onReject: vi.fn(), onEdit: vi.fn(), onRun: vi.fn(), onContinue: vi.fn(), ...over,
  };
  const utils = render(
    <I18nProvider>
      <TurnView {...props} />
    </I18nProvider>,
  );
  return { ...utils, props };
}

const out = (tool: 'read_manifest' | 'edit_files', vars: Record<string, number>) => ({ tool, vars });
const run = (status: RunRecord['status'], steps: StepRecord[]): RunRecord => ({ runSeq: 1, status, startedAt: '2026-07-01T09:00:00.000Z', steps });
const EM_DASH = String.fromCharCode(0x2014);

describe('TurnView', () => {
  it('라우터: 선정 결과·점수 표·AI 시뮬레이션 배지(라우터·계획), 턴 제목은 h3', () => {
    renderTurn(makeTurn());
    expect(screen.getByText('선정: 일정 보드')).toBeTruthy();
    expect(screen.getByRole('table', { name: '프로젝트 점수 (상위 3개)' })).toBeTruthy();
    expect(screen.getAllByTestId('ai-sim-badge')).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 3, name: '지시 1' })).toBeTruthy();
  });
  it('일치 단어가 없는 점수 행은 em dash 대신 하이픈으로 표시한다', () => {
    renderTurn(makeTurn());
    const table = screen.getByRole('table', { name: '프로젝트 점수 (상위 3개)' });
    expect(table.textContent).not.toContain(EM_DASH);
    expect(within(table).getAllByText('-')).toHaveLength(3);
  });
  it('승인 대기: 단계 4개와 도구 이름, 승인하고 실행·계획 수정·반려가 핸들러를 부른다', () => {
    const turn = makeTurn();
    const { props } = renderTurn(turn);
    const plan = screen.getByTestId('ao-plan');
    expect(within(plan).getAllByRole('listitem')).toHaveLength(4);
    expect(within(plan).getByText('run_tests')).toBeTruthy();
    expect(screen.getByText('승인 전에는 어떤 도구도 실행되지 않습니다.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '승인하고 실행' }));
    fireEvent.click(screen.getByRole('button', { name: '계획 수정' }));
    fireEvent.click(screen.getByRole('button', { name: '반려' }));
    expect(props.onApprove).toHaveBeenCalledWith(turn);
    expect(props.onEdit).toHaveBeenCalledWith(turn);
    expect(props.onReject).toHaveBeenCalledWith(turn);
  });
  it('처리 중이면 승인 버튼을 누를 수 없고(aria-disabled, 클릭 무시), 반려된 계획은 안내만 남는다', () => {
    const { unmount, props } = renderTurn(makeTurn(), { busy: true });
    const approve = screen.getByRole('button', { name: '승인하고 실행' });
    expect(approve.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(approve);
    expect(props.onApprove).not.toHaveBeenCalled();
    unmount();
    renderTurn(makeTurn({ status: 'rejected' }));
    expect(screen.getByText('반려한 계획입니다. 지시를 바꿔 다시 보내세요.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '승인하고 실행' })).toBeNull();
  });
  it('대상 없음: 안내만 있고 계획·승인 버튼이 없다', () => {
    const base = makeTurn();
    renderTurn(makeTurn({ status: 'no-match', project: null, plan: [], route: { ...base.route, selectedId: null, intents: [] } }));
    expect(screen.getByText('맞는 프로젝트를 찾지 못했습니다. 다른 말로 지시해 보세요.')).toBeTruthy();
    expect(screen.queryByTestId('ao-plan')).toBeNull();
    expect(screen.queryByRole('button', { name: '승인하고 실행' })).toBeNull();
  });
  it('실패한 실행: 단계별 상태·시도 수·출력·오류, 다시 실행', () => {
    const turn = makeTurn({
      status: 'failed',
      runs: [
        run('failed', [
          { stepId: 'step-1', status: 'success', attempts: 1, output: out('read_manifest', { features: 10, automations: 3 }) },
          { stepId: 'step-2', status: 'success', attempts: 2, output: out('edit_files', { files: 3, lines: 40 }) },
          { stepId: 'step-3', status: 'failed', attempts: 2, error: 'SIMULATED_TOOL_ERROR' },
          { stepId: 'step-4', status: 'cancelled', attempts: 0 },
        ]),
      ],
    });
    const { props } = renderTurn(turn);
    const steps = screen.getAllByTestId('ao-step');
    expect(steps.map((s) => s.getAttribute('data-status'))).toEqual(['success', 'success', 'failed', 'cancelled']);
    expect(steps[0].textContent).toContain('기능 10개 · 자동화 3개 확인');
    expect(steps[0].textContent).toContain('read_manifest(schedule-board)');
    expect(steps[1].textContent).toContain('시도 2회');
    expect(steps[2].textContent).toContain('시뮬레이션 도구 오류');
    fireEvent.click(screen.getByRole('button', { name: '다시 실행' }));
    expect(props.onRun).toHaveBeenCalledWith(turn);
  });
  it('실행 중: 실시간 상태(재시도 대기)를 덧씌우고 다시 실행 버튼은 숨긴다', () => {
    const turn = makeTurn({
      status: 'running',
      runs: [
        run('running', [
          { stepId: 'step-1', status: 'success', attempts: 1, output: out('read_manifest', { features: 10, automations: 3 }) },
          { stepId: 'step-2', status: 'failed', attempts: 1, error: 'SIMULATED_TOOL_ERROR' },
          { stepId: 'step-3', status: 'pending', attempts: 0 },
          { stepId: 'step-4', status: 'pending', attempts: 0 },
        ]),
      ],
    });
    renderTurn(turn, { live: { jobId: 'turn-001-step-2', status: 'retrying', attempts: 1 }, busy: true });
    const step2 = screen.getAllByTestId('ao-step')[1];
    expect(step2.getAttribute('data-status')).toBe('retrying');
    expect(step2.textContent).toContain('재시도 대기');
    expect(step2.textContent).not.toContain('시뮬레이션 도구 오류');
    expect(screen.queryByRole('button', { name: '다시 실행' })).toBeNull();
    // 화면 읽기용 진행 알림: 지금 단계·상태·시도 번호
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('구현 B');
    expect(status.textContent).toContain('재시도 대기');
    expect(status.textContent).toContain('시도 1회');
  });
  it('진행 알림 영역은 실행 중이 아닐 때도 비어 있는 채로 남아 있고, 실행 중 시도는 지금 시도 번호를 알린다', () => {
    const turn = makeTurn({
      status: 'running',
      runs: [run('running', ['step-1', 'step-2', 'step-3', 'step-4'].map((stepId) => ({ stepId, status: 'pending' as const, attempts: 0 })))],
    });
    const { rerender, props } = renderTurn(turn);
    expect(screen.getByRole('status').textContent).toBe('');
    rerender(
      <I18nProvider>
        <TurnView {...props} live={{ jobId: 'turn-001-step-1', status: 'running', attempts: 0 }} />
      </I18nProvider>,
    );
    const text = screen.getByRole('status').textContent ?? '';
    expect(text).toContain('분석 A');
    expect(text).toContain('실행 중');
    expect(text).toContain('시도 1회');
  });
  it('완료: 결과 요약과 이어가기 버튼(마지막 턴에만)', () => {
    const turn = makeTurn({
      status: 'done',
      runs: [run('success', ['step-1', 'step-2', 'step-3', 'step-4'].map((stepId) => ({ stepId, status: 'success' as const, attempts: 1 })))],
      summary: { projectId: 'schedule-board', completed: 4, total: 4, outputs: [{ tool: 'write_report', vars: { sections: 4 } }] },
    });
    const { props, rerender } = renderTurn(turn);
    const summary = screen.getByTestId('ao-summary');
    expect(summary.textContent).toContain('일정 보드 대상 4/4단계 완료');
    expect(summary.textContent).toContain('보고서 초안 4개 절 작성');
    fireEvent.click(screen.getByRole('button', { name: '이 세션에 이어서 지시' }));
    expect(props.onContinue).toHaveBeenCalled();
    rerender(
      <I18nProvider>
        <TurnView {...props} isLast={false} />
      </I18nProvider>,
    );
    expect(screen.queryByRole('button', { name: '이 세션에 이어서 지시' })).toBeNull();
  });
});

describe('PlanEditor', () => {
  it('모든 단계를 빼면 오류, 저장하면 대상·제외 단계를 넘긴다', async () => {
    const onSubmit = vi.fn(async () => true);
    render(
      <I18nProvider>
        <PlanEditor turn={makeTurn()} agents={AGENTS} onSubmit={onSubmit} onCancel={vi.fn()} />
      </I18nProvider>,
    );
    const dialog = screen.getByRole('dialog', { name: '계획 수정' });
    const boxes = within(dialog).getAllByRole('checkbox');
    expect(boxes).toHaveLength(4);
    for (const box of boxes) fireEvent.click(box);
    fireEvent.click(within(dialog).getByRole('button', { name: '수정 저장' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe('단계를 하나 이상 남겨야 합니다.');
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(boxes[0]);
    fireEvent.change(within(dialog).getByLabelText('대상 프로젝트'), { target: { value: 'sales-studio' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '수정 저장' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ projectId: 'sales-studio', skip: ['step-2', 'step-3', 'step-4'] }));
  });
  it('저장이 실패하면 대화상자는 열린 채 저장 버튼에 포커스가 남고, 저장 중 다시 눌러도 한 번만 보낸다', async () => {
    let finish: (v: boolean) => void = () => {};
    const onSubmit = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    render(
      <I18nProvider>
        <PlanEditor turn={makeTurn()} agents={AGENTS} onSubmit={onSubmit} onCancel={vi.fn()} />
      </I18nProvider>,
    );
    const dialog = screen.getByRole('dialog', { name: '계획 수정' });
    const save = within(dialog).getByRole('button', { name: '수정 저장' });
    save.focus();
    fireEvent.click(save);
    fireEvent.click(save);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(save.getAttribute('aria-disabled')).toBe('true'));
    finish(false);
    await waitFor(() => expect(save.getAttribute('aria-disabled')).not.toBe('true'));
    expect(screen.getByRole('dialog', { name: '계획 수정' })).toBeTruthy();
    expect(document.activeElement).toBe(save);
  });
});
