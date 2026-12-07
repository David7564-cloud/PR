// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { JobAttempt, JobRun } from '@shared/engine/job-runner';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { RunHistory } from '../src/RunHistory';
import type { RunsHandle } from '../src/useRuns';

const AT = '2026-07-01T09:00:00.000Z';
const attempt = (n: number, ok: boolean): JobAttempt => (ok ? { n, startedAt: AT, finishedAt: AT, ok } : { n, startedAt: AT, finishedAt: AT, ok, error: 'SIMULATED_TIMEOUT' });
const RUNS: JobRun[] = [
  {
    id: 'send-queue-1-1', jobId: 'send-queue', label: 'send-queue', status: 'success', createdAt: AT, finishedAt: AT,
    attempts: [attempt(1, false), attempt(2, true)],
    result: { dryRun: false, planned: ['cand-001'], delivered: 1, bounced: 0, capLeft: 4, waiting: 0 },
  },
  {
    id: 'collect-1-2', jobId: 'collect', label: 'collect', status: 'success', createdAt: AT, finishedAt: AT,
    attempts: [attempt(1, true)], result: { imported: 7, duplicates: 1, remaining: 16 },
  },
  {
    id: 'send-queue-1-3', jobId: 'send-queue', label: 'send-queue', status: 'failed', createdAt: AT, finishedAt: AT,
    attempts: [attempt(1, false), attempt(2, false), attempt(3, false)],
  },
];

function handle(history: Partial<RunsHandle['history']> = {}, live: JobRun | null = RUNS[0]): RunsHandle {
  return { run: vi.fn(), running: false, live, history: { status: 'success', data: RUNS, error: undefined, retry: vi.fn(), ...history } };
}
const EM_DASH = String.fromCharCode(0x2014);
const renderHistory = (runs: RunsHandle) =>
  render(
    <I18nProvider>
      <RunHistory runs={runs} />
    </I18nProvider>,
  );

describe('RunHistory', () => {
  it('진행 상태 줄과 이력 표: 작업 이름·결과 요약·최근 오류', () => {
    renderHistory(handle());
    expect(screen.getByTestId('po-run-live').textContent).toBe('발송 큐: 성공 · 시도 2회');
    const table = screen.getByRole('table', { name: '작업 실행 이력' });
    expect(within(table).getByText('발송 1 · 반송 0')).toBeTruthy();
    expect(within(table).getByText('가져옴 7 · 중복 1')).toBeTruthy();
    expect(within(table).getAllByText('시뮬레이션 타임아웃')).toHaveLength(2);
    expect(within(table).getByText('실패')).toBeTruthy();
    expect(within(table).getAllByText('발송 큐')).toHaveLength(2);
  });
  it('요약·오류가 없는 칸은 em dash 대신 하이픈으로 표시한다', () => {
    renderHistory(handle());
    const table = screen.getByRole('table', { name: '작업 실행 이력' });
    expect(table.textContent).not.toContain(EM_DASH);
    expect(within(table).getAllByText('-').length).toBeGreaterThan(0);
  });
  it('이력 조회 실패는 다시 시도', () => {
    const retry = vi.fn();
    renderHistory(handle({ status: 'error', data: undefined, retry }));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(retry).toHaveBeenCalled();
  });
  it('기록이 없으면 안내, 진행 상태 줄 없음', () => {
    renderHistory(handle({ data: [] }, null));
    expect(screen.getByText('아직 실행 기록이 없습니다.')).toBeTruthy();
    expect(screen.queryByTestId('po-run-live')).toBeNull();
  });
  it('보낼 것이 없는 큐 실행은 이유를 요약한다(대기열 비어 있음 / 일일 한도)', () => {
    const empty = { dryRun: false, planned: [], delivered: 0, bounced: 0, capLeft: 5, waiting: 0 };
    const rows: JobRun[] = [
      { ...RUNS[0], id: 'send-queue-a', attempts: [attempt(1, true)], result: empty },
      { ...RUNS[0], id: 'send-queue-b', attempts: [attempt(1, true)], result: { ...empty, capLeft: 0, waiting: 2 } },
    ];
    renderHistory(handle({ data: rows }, null));
    expect(screen.getByText('보낼 대상 없음 (대기 0건)')).toBeTruthy();
    expect(screen.getByText('보낼 대상 없음 (일일 한도 도달)')).toBeTruthy();
  });
  it('다시 읽기 실패: 마지막 이력을 둔 채 알림과 다시 시도', () => {
    const retry = vi.fn();
    renderHistory(handle({ status: 'error', retry }));
    expect(screen.getByRole('table', { name: '작업 실행 이력' })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: '다시 시도' }));
    expect(retry).toHaveBeenCalled();
  });
  it('화면 읽기 알림은 항상 하나 있고 실행 중에만 글자가 있다(결과는 토스트가 알림)', () => {
    const { rerender } = renderHistory(handle());
    expect(screen.getByRole('status').textContent).toBe('');
    rerender(
      <I18nProvider>
        <RunHistory runs={handle({}, { ...RUNS[0], status: 'retrying', attempts: [attempt(1, false)] })} />
      </I18nProvider>,
    );
    expect(screen.getByRole('status').textContent).toBe('발송 큐: 재시도 대기 · 시도 1회');
  });
});

