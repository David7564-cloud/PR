import { locked } from '@shared/demo-kit/lock';
import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok, type HandlerContext } from '@shared/mock-api/types';
import type { RevenueWorld } from '@synthetic/revenue-world';
import { addDays, daysBetween } from '@synthetic/world';
import {
  API, makeIngest, maxDate, pad3, rowKey, STATE_KEY,
  type DatasetView, type IngestNextResult, type LoadResult, type RaState, type StagedUpload, type StagedView, type UploadsView,
} from './domain';
import { catalogFrom, sampleCsv, worldRecords } from './generator';
import { loadState, mutateState, readState, worldFor, type HandlerEnv } from './state';
import { canLoad, contextFor, keysOf, validateCsv, validateRecords } from './validate';

export { worldFor } from './state';

export interface RevenueAnalyticsDeps { now?: () => Date }

const MAX_FILE_NAME = 120;
const stagedView = (s: StagedUpload): StagedView => ({ id: s.id, fileName: s.fileName, report: s.report });

function datasetView(s: RaState, ctx: HandlerContext): DatasetView {
  const asOf = maxDate(s.rows);
  return {
    catalog: catalogFrom(worldFor(ctx.seed, ctx.scenario)),
    rows: s.rows,
    asOf,
    latestIngest: s.ingests[s.ingests.length - 1] ?? null,
    pendingDays: asOf ? Math.max(0, daysBetween(asOf, s.today)) : 0,
  };
}

function requireStaged(s: RaState, id: string): StagedUpload {
  if (!s.staged || s.staged.id !== id) throw new MockApiError('NOT_FOUND', `검증 결과 없음: ${id}`);
  return s.staged;
}

/** `/api/revenue-analytics/...` 핸들러 등록. 모두 순수 함수 + 저장소(ctx.store) 만 쓴다. */
export function registerRevenueAnalytics(api: MockApi, deps: RevenueAnalyticsDeps = {}): void {
  const env: HandlerEnv = { now: deps.now ?? (() => new Date()) };
  const stamp = () => env.now().toISOString();

  api.register(`GET ${API}/dataset`, (_req, ctx) =>
    locked(ctx.store, async () => {
      const s = await loadState(ctx, env);
      if (ctx.scenario === 'error' && !s.firstLoadFailed) {
        s.firstLoadFailed = true;
        await ctx.store.set(STATE_KEY, s);
        throw new MockApiError('SIMULATED_FAILURE', '오류 시나리오: 첫 조회를 일부러 실패시킵니다');
      }
      return ok(datasetView(s, ctx));
    }),
  );

  api.register(`GET ${API}/sample`, (_req, ctx) => ok(sampleCsv(worldFor(ctx.seed, ctx.scenario))));

  api.register(`GET ${API}/uploads`, (_req, ctx) =>
    readState(ctx, env, (s) => {
      const view: UploadsView = { staged: s.staged ? stagedView(s.staged) : null, history: [...s.ingests].reverse() };
      return ok(view);
    }),
  );

  api.register(`POST ${API}/uploads`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const body = (req.body ?? {}) as { fileName?: unknown; text?: unknown };
      if (typeof body.text !== 'string') throw new MockApiError('VALIDATION', 'text:required');
      const name = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, MAX_FILE_NAME) : '';
      const { report, rows } = validateCsv(body.text, contextFor(catalogFrom(worldFor(ctx.seed, ctx.scenario)), keysOf(s.rows)));
      s.seq.upload += 1;
      s.staged = { id: `upl-${pad3(s.seq.upload)}`, fileName: name || 'upload.csv', report, rows };
      return ok(stagedView(s.staged));
    }),
  );

  api.register(`POST ${API}/uploads/:id/load`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const staged = requireStaged(s, req.params.id);
      if (!canLoad(staged.report)) throw new MockApiError('INVALID_STATE', '적재할 수 있는 행이 없습니다');
      // 검증 뒤에 다른 경로(자동 수집)로 같은 행이 들어왔을 수 있으므로 적재 직전에 다시 거른다.
      const existing = keysOf(s.rows);
      const fresh = staged.rows.filter((r) => !existing.has(rowKey(r)));
      const counts = { ...staged.report.counts, existing: staged.report.counts.existing + (staged.rows.length - fresh.length) };
      s.rows.push(...fresh);
      s.seq.ingest += 1;
      const ingest = makeIngest(s.seq.ingest, stamp(), 'upload', staged.fileName, fresh, counts);
      s.ingests.push(ingest);
      s.staged = null;
      const result: LoadResult = { added: fresh.length, asOf: maxDate(s.rows), ingest };
      return ok(result);
    }),
  );

  api.register(`DELETE ${API}/uploads/:id`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const staged = requireStaged(s, req.params.id);
      s.staged = null;
      return ok({ id: staged.id });
    }),
  );

  /** 툴바 "데이터 추가": 다음 날 하루치를 세계 데이터에서 가져와 같은 검증기로 적재(예약 수집 시뮬레이션). */
  api.register(`POST ${API}/ingest-next`, (_req, ctx) =>
    mutateState(ctx, env, (s) => ok(ingestNextDay(s, worldFor(ctx.seed, ctx.scenario), stamp()))),
  );
}

/**
 * 자동 수집 하루치(상태를 직접 고친다). 다음 날 = max(적재된 마지막 날짜, 수집 커서) + 1.
 * 그날 행이 없거나 모두 걸러져도 이력(건수 포함)을 남기고 커서를 옮겨, 다음 수집이 같은 날에 갇히지 않는다.
 * 세계에 데이터가 아예 없거나 오늘을 지나면 { date: null }.
 */
export function ingestNextDay(s: RaState, world: RevenueWorld, at: string): IngestNextResult {
  const asOf = maxDate(s.rows);
  const cursor = s.ingestCursor ?? null;
  const last = asOf && cursor ? (asOf > cursor ? asOf : cursor) : (asOf ?? cursor);
  const next = last ? addDays(last, 1) : world.startDate;
  if (world.facts.length === 0 || next > s.today) return { date: null, added: 0 };
  const records = worldRecords(world, next, next);
  const { report, rows } = validateRecords(records, contextFor(catalogFrom(world), keysOf(s.rows)));
  s.rows.push(...rows);
  s.seq.ingest += 1;
  s.ingests.push({ ...makeIngest(s.seq.ingest, at, 'auto', null, rows, report.counts), from: next, to: next });
  s.ingestCursor = next;
  return { date: next, added: rows.length };
}
