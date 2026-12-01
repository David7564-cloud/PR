import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok } from '@shared/mock-api/types';
import type { ScenarioWorld } from '@synthetic/scenarios';
import { API, WATCH_LIMIT, type MwState, type WatchItem } from './domain';
import { channelPool, dailyRanking, externalChannels, ourCatalog } from './generator';
import { matchToCatalog } from './match';
import { mutateState, readState, worldFor } from './state';
import { healthOf, latestCollected, snapshotView, watchView } from './views';
import { registerJobHandlers } from './job-handlers';

export { runsKey, worldFor } from './state';

const ITEM_ID = /^[a-z0-9-]{1,40}$/;

function parseWatch(raw: unknown): { itemId: string; name: string } {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const itemId = typeof o.itemId === 'string' ? o.itemId.trim() : '';
  const name = typeof o.name === 'string' ? o.name.trim() : '';
  const errors: string[] = [];
  if (!itemId) errors.push('itemId:required');
  else if (!ITEM_ID.test(itemId)) errors.push('itemId:invalid');
  if (!name) errors.push('name:required');
  else if (name.length > 80) errors.push('name:too-long');
  if (errors.length > 0) throw new MockApiError('VALIDATION', errors.join(','));
  return { itemId, name };
}

/**
 * 외부 채널 항목에서 id 를 찾아 이름을 정한다. 보낸 이름은 믿지 않는다: 같은 콘텐츠가 채널마다 다르게 적혀 있으면
 * 보낸 이름이 그 표기 중 하나일 때만 그것을, 아니면 첫 채널의 표기를 쓴다. 어느 채널에도 없으면 NOT_FOUND.
 */
function resolveItem(world: ScenarioWorld, input: { itemId: string; name: string }): { itemId: string; name: string } {
  const names: string[] = [];
  for (const c of externalChannels(world)) {
    const hit = channelPool(world, c.id).find((i) => i.id === input.itemId);
    if (hit) names.push(hit.name);
  }
  if (names.length === 0) throw new MockApiError('NOT_FOUND', `외부 채널 항목 없음: ${input.itemId}`);
  return { itemId: input.itemId, name: names.includes(input.name) ? input.name : names[0] };
}

/** 이미 있으면 그대로 돌려주고, 없으면 한도 안에서 추가한다. 추가 시각은 가상 시각. */
function addWatch(s: MwState, input: { itemId: string; name: string }): WatchItem {
  const existing = s.watchlist.find((w) => w.itemId === input.itemId);
  if (existing) return existing;
  if (s.watchlist.length >= WATCH_LIMIT) throw new MockApiError('LIMIT', `관심 목록은 ${WATCH_LIMIT}개까지입니다`);
  const item: WatchItem = { ...input, addedAt: s.clock };
  s.watchlist.push(item);
  return item;
}

/** `/api/market-watch/...` 핸들러 등록. 모두 저장소(ctx.store)와 합성 세계만 쓰는 순수 함수다. */
export function registerMarketWatch(api: MockApi): void {
  api.register(`GET ${API}/snapshot`, (req, ctx) =>
    readState(ctx, async (s) => {
      const { jobs } = await healthOf(ctx, s);
      const catalogStale = jobs.some((j) => j.jobId === 'catalog-sync' && j.stale);
      return ok(snapshotView(worldFor(s.seed, s.scenario), s, { channel: req.query.channel, date: req.query.date }, catalogStale));
    }),
  );

  api.register(`GET ${API}/watchlist`, (_req, ctx) => readState(ctx, (s) => ok(watchView(worldFor(s.seed, s.scenario), s))));

  api.register(`POST ${API}/watchlist`, (req, ctx) => mutateState(ctx, (s) => ok(addWatch(s, resolveItem(worldFor(s.seed, s.scenario), parseWatch(req.body))))));

  // 툴바 "데이터 추가"(M13): 최신 수집일의 채널 순서·순위 순으로 관심 목록에 없는 첫 미취급·확인 필요 항목.
  api.register(`POST ${API}/watchlist/suggest`, (_req, ctx) =>
    mutateState(ctx, (s) => {
      const world = worldFor(s.seed, s.scenario);
      const date = latestCollected(s);
      const watched = new Set(s.watchlist.map((w) => w.itemId));
      const catalog = ourCatalog(world);
      if (date) {
        for (const c of externalChannels(world)) {
          const hit = dailyRanking(world, c.id, date).find((r) => !watched.has(r.itemId) && matchToCatalog(r.name, catalog).judgement !== 'carried');
          if (hit) return ok(addWatch(s, { itemId: hit.itemId, name: hit.name }));
        }
      }
      throw new MockApiError('NO_CANDIDATE', '추가할 후보가 없습니다');
    }),
  );

  api.register(`DELETE ${API}/watchlist/:itemId`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const id = req.params.itemId;
      if (!s.watchlist.some((w) => w.itemId === id)) throw new MockApiError('NOT_FOUND', `관심 항목 없음: ${id}`);
      s.watchlist = s.watchlist.filter((w) => w.itemId !== id);
      return ok({ itemId: id });
    }),
  );

  registerJobHandlers(api);
}
