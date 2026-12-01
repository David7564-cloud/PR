import { describe, expect, it, vi } from 'vitest';
import { createJobRunner, type JobStatus } from '@shared/engine/job-runner';
import { createMemoryStore } from '@shared/mock-api/store';

const noSleep = async () => {};

describe('JobRunner', () => {
  it('첫 시도 성공', async () => {
    const runner = createJobRunner({ store: createMemoryStore(), sleep: noSleep });
    const run = await runner.execute({ id: 'collect', label: '수집', maxRetries: 2, run: async () => 'ok' });
    expect(run.status).toBe('success');
    expect(run.attempts).toHaveLength(1);
    expect(run.result).toBe('ok');
  });
  it('두 번 실패 후 성공하고 상태 전이를 알린다', async () => {
    const statuses: JobStatus[] = [];
    const runner = createJobRunner({ store: createMemoryStore(), sleep: noSleep, onUpdate: (r) => statuses.push(r.status) });
    const run = await runner.execute({
      id: 'mail',
      label: '메일',
      maxRetries: 2,
      run: async ({ attempt }) => {
        if (attempt < 3) throw new Error(`fail ${attempt}`);
        return attempt;
      },
    });
    expect(run.status).toBe('success');
    expect(run.attempts.map((a) => a.ok)).toEqual([false, false, true]);
    expect(statuses).toEqual(['queued', 'running', 'retrying', 'running', 'retrying', 'running', 'success']);
  });
  it('재시도 소진 시 failed', async () => {
    const runner = createJobRunner({ store: createMemoryStore(), sleep: noSleep });
    const run = await runner.execute({
      id: 'x',
      label: 'x',
      maxRetries: 1,
      run: async () => {
        throw new Error('down');
      },
    });
    expect(run.status).toBe('failed');
    expect(run.attempts).toHaveLength(2);
    expect(run.attempts[1].error).toBe('down');
  });
  it('이력은 최신순으로 저장되고 지울 수 있다', async () => {
    const runner = createJobRunner({ store: createMemoryStore(), sleep: noSleep, historyLimit: 2 });
    for (const id of ['a', 'b', 'c']) await runner.execute({ id, label: id, maxRetries: 0, run: async () => id });
    expect((await runner.history()).map((r) => r.jobId)).toEqual(['c', 'b']);
    await runner.clearHistory();
    expect(await runner.history()).toEqual([]);
  });
  it('이력 한도로 잘려도 가장 최근 실행(라벨)은 남는다(라벨 번호로 실행 번호를 세는 데모의 전제)', async () => {
    const runner = createJobRunner({ store: createMemoryStore(), sleep: noSleep, historyLimit: 3 });
    for (let n = 1; n <= 5; n++) await runner.execute({ id: 'job', label: `job-${n}`, maxRetries: 0, run: async () => n });
    expect((await runner.history()).map((r) => r.label)).toEqual(['job-5', 'job-4', 'job-3']);
  });
  it('signal 이 중단되면 다음 시도를 하지 않고, 이력 저장·마지막 알림 없이 끝낸다(이전 세계의 늦은 실행)', async () => {
    const store = createMemoryStore();
    const statuses: JobStatus[] = [];
    const runner = createJobRunner({ store, sleep: noSleep, onUpdate: (r) => statuses.push(r.status) });
    const signal = { aborted: false };
    let calls = 0;
    const run = await runner.execute({
      id: 'sync',
      label: '동기화',
      maxRetries: 2,
      signal,
      run: async () => {
        calls += 1;
        signal.aborted = true;
        throw new Error('late');
      },
    });
    expect(calls).toBe(1);
    expect(run.status).toBe('failed');
    expect(statuses).toEqual(['queued', 'running']);
    expect(await runner.history()).toEqual([]);
  });
  it('음수 maxRetries 는 오류', async () => {
    const runner = createJobRunner({ store: createMemoryStore(), sleep: noSleep });
    await expect(runner.execute({ id: 'x', label: 'x', maxRetries: -1, run: async () => 1 })).rejects.toThrow(RangeError);
  });
  it('정수가 아닌 maxRetries(NaN·소수)는 오류', async () => {
    const runner = createJobRunner({ store: createMemoryStore(), sleep: noSleep });
    await expect(runner.execute({ id: 'x', label: 'x', maxRetries: Number.NaN, run: async () => 1 })).rejects.toThrow(RangeError);
    await expect(runner.execute({ id: 'x', label: 'x', maxRetries: 1.5, run: async () => 1 })).rejects.toThrow(RangeError);
  });
  it('동시 실행해도 이력이 유실되지 않는다', async () => {
    const runner = createJobRunner({ store: createMemoryStore(), sleep: noSleep });
    await Promise.all(['a', 'b', 'c', 'd'].map((id) => runner.execute({ id, label: id, maxRetries: 0, run: async () => id })));
    expect((await runner.history()).map((r) => r.jobId).sort()).toEqual(['a', 'b', 'c', 'd']);
  });
  it('onUpdate 리스너 예외가 실행을 깨지 않는다', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const runner = createJobRunner({
        store: createMemoryStore(),
        sleep: noSleep,
        onUpdate: () => {
          throw new Error('listener');
        },
      });
      const run = await runner.execute({ id: 'x', label: 'x', maxRetries: 0, run: async () => 1 });
      expect(run.status).toBe('success');
      expect(await runner.history()).toHaveLength(1);
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
  it('retryDelayMs 함수로 실패 횟수마다 대기 시간을 바꾼다(백오프)', async () => {
    const waits: number[] = [];
    const runner = createJobRunner({
      store: createMemoryStore(),
      sleep: async (ms) => {
        waits.push(ms);
      },
      retryDelayMs: (failed) => 1000 * 2 ** (failed - 1),
    });
    const run = await runner.execute({
      id: 'x',
      label: 'x',
      maxRetries: 3,
      run: async ({ attempt }) => {
        if (attempt < 4) throw new Error('e');
        return attempt;
      },
    });
    expect(run.status).toBe('success');
    expect(waits).toEqual([1000, 2000, 4000]);
  });
  it('retryDelayMs 숫자는 기존처럼 고정 간격', async () => {
    const waits: number[] = [];
    const runner = createJobRunner({
      store: createMemoryStore(),
      sleep: async (ms) => {
        waits.push(ms);
      },
      retryDelayMs: 250,
    });
    await runner.execute({
      id: 'x',
      label: 'x',
      maxRetries: 2,
      run: async () => {
        throw new Error('e');
      },
    });
    expect(waits).toEqual([250, 250]);
  });
  it('retryable 이 거짓이면 재시도·대기 없이 실패로 끝내고 이력에 남긴다(전제 조건 실패)', async () => {
    const store = createMemoryStore();
    const sleep = vi.fn(async () => {});
    const runner = createJobRunner({ store, sleep, historyKey: 'h' });
    const run = await runner.execute({
      id: 'q',
      label: 'q',
      maxRetries: 2,
      retryable: (e) => e instanceof Error && e.message === 'TIMEOUT',
      run: async () => {
        throw new Error('INVALID_STATE');
      },
    });
    expect(run.status).toBe('failed');
    expect(run.attempts.map((a) => a.error)).toEqual(['INVALID_STATE']);
    expect(sleep).not.toHaveBeenCalled();
    expect((await runner.history()).map((r) => r.id)).toEqual([run.id]);
  });
  it('retryable 이 참인 오류만 재시도한다', async () => {
    const runner = createJobRunner({ store: createMemoryStore(), sleep: noSleep });
    const run = await runner.execute({
      id: 'q',
      label: 'q',
      maxRetries: 2,
      retryable: (e) => e instanceof Error && e.message === 'TIMEOUT',
      run: async ({ attempt }) => {
        throw new Error(attempt === 1 ? 'TIMEOUT' : 'INVALID_STATE');
      },
    });
    expect(run.status).toBe('failed');
    expect(run.attempts.map((a) => a.error)).toEqual(['TIMEOUT', 'INVALID_STATE']);
  });
});
