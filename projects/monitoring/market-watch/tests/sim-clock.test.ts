import { describe, expect, it } from 'vitest';
import { createJobRunner } from '@shared/engine/job-runner';
import { createMemoryStore } from '@shared/mock-api/store';
import { ATTEMPT_MS, backoffMs } from '../domain';
import { createSimClock } from '../sim-clock';

describe('createSimClock', () => {
  it('기다리지 않고 시각만 옮기고, now() 는 복사본을 준다', async () => {
    const clock = createSimClock('2026-06-30T08:00:00.000Z');
    clock.advance(20_000);
    expect(clock.iso()).toBe('2026-06-30T08:00:20.000Z');
    const t0 = Date.now();
    await clock.sleep(3_600_000);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(clock.iso()).toBe('2026-06-30T09:00:20.000Z');
    clock.now().setUTCFullYear(2000);
    expect(clock.iso()).toBe('2026-06-30T09:00:20.000Z');
  });
  it('잘못된 시작 시각·음수 시간은 오류', async () => {
    expect(() => createSimClock('nope')).toThrow(RangeError);
    const clock = createSimClock('2026-06-30T08:00:00.000Z');
    expect(() => clock.advance(-1)).toThrow(RangeError);
    await expect(clock.sleep(-1)).rejects.toThrow(RangeError);
  });
  it('JobRunner 와 함께 쓰면 시도 시간과 백오프(30초→60초)가 가상 시각에 남는다', async () => {
    const clock = createSimClock('2026-06-30T08:00:00.000Z');
    const runner = createJobRunner({ store: createMemoryStore(), now: clock.now, sleep: clock.sleep, retryDelayMs: backoffMs });
    const run = await runner.execute({
      id: 'rank-collect',
      label: '2026-06-30',
      maxRetries: 2,
      run: async ({ attempt }) => {
        clock.advance(ATTEMPT_MS);
        if (attempt < 3) throw new Error('SOURCE_TIMEOUT');
        return 'ok';
      },
    });
    expect(run.status).toBe('success');
    expect(run.attempts.map((a) => [a.startedAt.slice(11, 19), a.finishedAt.slice(11, 19), a.ok])).toEqual([
      ['08:00:00', '08:00:20', false],
      ['08:00:50', '08:01:10', false],
      ['08:02:10', '08:02:30', true],
    ]);
    expect(run.createdAt).toBe('2026-06-30T08:00:00.000Z');
    expect(run.finishedAt).toBe('2026-06-30T08:02:30.000Z');
  });
});
