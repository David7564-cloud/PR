import { describe, expect, it } from 'vitest';
import type { JobRun } from '@shared/engine/job-runner';
import { createMemoryStore } from '@shared/mock-api/store';
import type { HandlerContext } from '@shared/mock-api/types';
import { JOB_IDS } from '../domain';
import { jobHealth } from '../health';
import { executeJob, pruneRuns } from '../jobs';
import { loadRuns, loadState } from '../state';
import { makeRun } from './helpers';

const ctxOf = (): HandlerContext => ({ seed: 42, scenario: 'normal', store: createMemoryStore() });

describe('pruneRuns', () => {
  it('한도를 넘으면 오래된 실행을 버리되, 회차마다 결과를 정하는 실행(최신 성공, 성공이 없으면 최신 실행)은 남긴다', () => {
    const runs: JobRun[] = [
      makeRun('rank-collect', '2026-06-30', [false]),
      makeRun('rank-collect', '2026-06-30', [false]),
      makeRun('rank-collect', '2026-06-29', [false]),
      makeRun('rank-collect', '2026-06-29', [true]),
      makeRun('rank-collect', '2026-06-28', [false]),
    ].map((r, i) => ({ ...r, id: `r${i}` }));
    expect(pruneRuns(runs, 1).map((r) => r.id)).toEqual(['r0', 'r3', 'r4']);
    expect(pruneRuns(runs, 10)).toEqual(runs);
  });
});

describe('executeJob 이력 한도', () => {
  it('여러 번 실행해 한도를 넘어도 미리 채운 지난 회차는 그대로 성공이다', async () => {
    const ctx = ctxOf();
    const s = await loadState(ctx);
    for (let i = 0; i < 12; i++) await executeJob(ctx, s, 'catalog-sync', 5);
    const runs = await loadRuns(ctx, 'catalog-sync');
    expect(runs.filter((r) => r.label === s.today).length).toBeLessThanOrEqual(5);
    const h = jobHealth('catalog-sync', runs, s.since['catalog-sync'], s.today, s.clock);
    expect(h.slots).toHaveLength(14);
    expect(h.slots.every((x) => x.status === 'success')).toBe(true);
    expect(h.status).toBe('ok');
    for (const j of JOB_IDS) expect(Array.isArray(await loadRuns(ctx, j))).toBe(true);
  });
});
