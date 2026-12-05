// @vitest-environment jsdom
import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createJobRunner, type JobRun } from '@shared/engine/job-runner';
import { createMemoryStore } from '@shared/mock-api/store';
import { initialState } from '../generator';
import { STATE_KEY, worldFor } from '../handlers';
import { COLLECT_JOB, nextRunIndex, QUEUE_JOB, runLabel, useRuns, type RunsHandle } from '../src/useRuns';
import { renderInShell } from './ui-helpers';

let current: RunsHandle | null = null;
function Harness() {
  current = useRuns(0);
  return null;
}
async function mount(query = 'seed=42', store = createMemoryStore()) {
  current = null;
  const view = renderInShell(<Harness />, query, store);
  await waitFor(() => expect(current).not.toBeNull());
  return { view, store };
}
const run = async (jobId: typeof COLLECT_JOB | typeof QUEUE_JOB) => {
  let r: JobRun | null = null;
  await act(async () => {
    r = await current!.run(jobId);
  });
  return r as JobRun | null;
};
const fakeRun = (jobId: string, label: string): JobRun => ({ id: label, jobId, label, status: 'success', attempts: [], createdAt: '' });

describe('nextRunIndex', () => {
  it('라벨 번호 최댓값 + 1 (이력이 잘려도 번호가 멈추지 않는다)', () => {
    expect(nextRunIndex([], QUEUE_JOB)).toBe(1);
    const pruned = [fakeRun(QUEUE_JOB, 'send-queue-205'), fakeRun(QUEUE_JOB, 'send-queue-204'), fakeRun(COLLECT_JOB, 'collect-9')];
    expect(nextRunIndex(pruned, QUEUE_JOB)).toBe(206);
    expect(nextRunIndex(pruned, COLLECT_JOB)).toBe(10);
  });
});

describe('실행 번호 + 이력 한도', () => {
  it('보관 한도보다 많이 실행해도 다음 실행 번호는 계속 늘어난다', async () => {
    const runner = createJobRunner({ store: createMemoryStore(), sleep: async () => {}, historyLimit: 3 });
    for (let i = 0; i < 7; i++) {
      const n = nextRunIndex(await runner.history(), QUEUE_JOB);
      await runner.execute({ id: QUEUE_JOB, label: runLabel(QUEUE_JOB, n), maxRetries: 0, run: async () => n });
    }
    expect(await runner.history()).toHaveLength(3);
    expect(nextRunIndex(await runner.history(), QUEUE_JOB)).toBe(8);
  });
});

describe('useRuns', () => {
  it('오류 시나리오: 1차 시도 실패는 재시도해 성공, 3번째 실행은 모든 시도 실패', async () => {
    await mount('seed=42&scenario=error');
    const r1 = await run(QUEUE_JOB);
    const r2 = await run(QUEUE_JOB);
    const r3 = await run(QUEUE_JOB);
    expect([r1, r2, r3].map((r) => r?.status)).toEqual(['success', 'success', 'failed']);
    expect([r1, r2, r3].map((r) => r?.attempts.length)).toEqual([2, 2, 3]);
    expect([r1, r2, r3].map((r) => r?.label)).toEqual(['send-queue-1', 'send-queue-2', 'send-queue-3']);
    expect(r3!.attempts.every((a) => a.error === 'SIMULATED_TIMEOUT')).toBe(true);
  });
  it('전제 조건 실패(INVALID_STATE)는 재시도 없이 한 번만 시도하고 실패 실행으로 기록한다', async () => {
    const store = createMemoryStore();
    await mount('seed=42', store);
    await store.set(STATE_KEY, initialState(worldFor(7, 'normal')));
    const r = await run(COLLECT_JOB);
    expect(r).toMatchObject({ status: 'failed', attempts: [{ ok: false, error: 'INVALID_STATE' }] });
    // 다시 읽기는 부르는 쪽 책임(앱에서는 변경 요청 실행기가 한다).
    await act(async () => current!.history.retry());
    await waitFor(() => expect(current!.history.data?.map((x) => x.id)).toEqual([r!.id]));
  });
  it('실행 중에 다시 부르면 바로 null(두 번 실행하지 않음)', async () => {
    await mount();
    let a: Promise<JobRun | null> | undefined;
    let b: Promise<JobRun | null> | undefined;
    await act(async () => {
      a = current!.run(COLLECT_JOB);
      b = current!.run(COLLECT_JOB);
      await Promise.all([a, b]);
    });
    expect((await a)?.status).toBe('success');
    expect(await b).toBeNull();
  });
  it('화면을 떠나면 늦게 끝난 실행은 null 이고 이력을 남기지 않는다', async () => {
    const { view, store } = await mount();
    const pending = current!.run(COLLECT_JOB);
    view.unmount();
    expect(await pending).toBeNull();
    expect(await store.get('run-history')).toBeUndefined();
  });
});
