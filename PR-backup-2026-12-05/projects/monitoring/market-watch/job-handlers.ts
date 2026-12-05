import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok } from '@shared/mock-api/types';
import { API, isJobId, type JobsData, type RunResponse } from './domain';
import { executeJob } from './jobs';
import { buildReport } from './report';
import { mutateState, readState, worldFor } from './state';
import { healthOf } from './views';

export function registerJobHandlers(api: MockApi): void {
  api.register(`GET ${API}/jobs`, (_req, ctx) =>
    readState(ctx, async (s) => {
      const { jobs, history } = await healthOf(ctx, s);
      const data: JobsData = { now: s.clock, today: s.today, jobs, history, reports: Object.keys(s.reports).sort().reverse() };
      return ok(data);
    }),
  );

  api.register(`POST ${API}/jobs/:jobId/run`, (req, ctx) =>
    mutateState(ctx, async (s) => {
      const jobId = req.params.jobId;
      if (!isJobId(jobId)) throw new MockApiError('NOT_FOUND', `작업 없음: ${jobId}`);
      const runs = [await executeJob(ctx, s, jobId)];
      // 수집이 성공하면 같은 회차 리포트를 이어서 만든다(수집 → 변동 → 리포트).
      if (jobId === 'rank-collect' && runs[0].status === 'success') runs.push(await executeJob(ctx, s, 'report-build'));
      const data: RunResponse = { runs };
      return ok(data);
    }),
  );

  api.register(`GET ${API}/report`, (req, ctx) =>
    readState(ctx, (s) => {
      const dates = Object.keys(s.reports).sort();
      const date = req.query.date || dates[dates.length - 1];
      if (!date || !s.reports[date]) throw new MockApiError('NOT_FOUND', '리포트가 없습니다');
      return ok(buildReport(worldFor(s.seed, s.scenario), s, date));
    }),
  );
}
