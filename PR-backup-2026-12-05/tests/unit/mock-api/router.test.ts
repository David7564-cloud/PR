import { describe, expect, it } from 'vitest';
import { createMockApi, type MockApiOptions } from '@shared/mock-api/router';
import { createMemoryStore } from '@shared/mock-api/store';
import { isApiError, MockApiError, ok } from '@shared/mock-api/types';

const noSleep = async () => {};
const make = (over: Partial<MockApiOptions> = {}) =>
  createMockApi({ seed: 1, scenario: 'normal', store: createMemoryStore(), latencyMs: [0, 0], sleep: noSleep, ...over });

describe('createMockApi', () => {
  it('경로 파라미터·쿼리·바디를 전달한다', async () => {
    const api = make();
    api.register('GET /api/demo/items/:id', (req) => ok({ id: req.params.id, q: req.query.q }));
    api.register('POST /api/demo/items', (req) => ok(req.body));
    expect(await api.request('GET /api/demo/items/7?q=x')).toEqual({ data: { id: '7', q: 'x' } });
    expect(await api.request('POST /api/demo/items', { a: 1 })).toEqual({ data: { a: 1 } });
  });
  it('오류 코드', async () => {
    const api = make();
    api.register('GET /api/demo/fail', () => {
      throw new MockApiError('BAD', 'bad');
    });
    api.register('GET /api/demo/crash', () => {
      throw new Error('boom');
    });
    const code = async (spec: string) => {
      const r = await api.request(spec);
      return isApiError(r) ? r.error.code : 'OK';
    };
    expect(await code('GET /api/demo/none')).toBe('NOT_FOUND');
    expect(await code('GET /other')).toBe('INVALID_PATH');
    expect(await code('FETCH /api/demo')).toBe('INVALID_SPEC');
    expect(await code('GET /api/demo/fail')).toBe('BAD');
    expect(await code('GET /api/demo/crash')).toBe('INTERNAL');
  });
  it('error 시나리오에서만 타임아웃을 주입한다', async () => {
    const run = async (scenario: 'normal' | 'error') => {
      const api = make({ scenario });
      api.register('GET /api/demo/x', () => ok(1));
      const rs = await Promise.all(Array.from({ length: 50 }, () => api.request('GET /api/demo/x')));
      return rs.filter((r) => isApiError(r) && r.error.code === 'SIMULATED_TIMEOUT').length;
    };
    expect(await run('normal')).toBe(0);
    expect(await run('error')).toBeGreaterThan(0);
  });
  it('기본 지연은 100~600ms', async () => {
    const waits: number[] = [];
    const api = createMockApi({ seed: 1, scenario: 'normal', store: createMemoryStore(), sleep: async (ms) => void waits.push(ms) });
    api.register('GET /api/demo/x', () => ok(1));
    for (let i = 0; i < 20; i++) await api.request('GET /api/demo/x');
    waits.forEach((w) => expect(w >= 100 && w <= 600).toBe(true));
  });
  it('핸들러는 저장소를 쓴다', async () => {
    const api = make();
    api.register('PUT /api/demo/kv/:k', async (req, ctx) => {
      await ctx.store.set(req.params.k, req.body);
      return ok(await ctx.store.get(req.params.k));
    });
    expect(await api.request('PUT /api/demo/kv/a', 5)).toEqual({ data: 5 });
  });
  it('깨진 퍼센트 인코딩은 INVALID_PATH 응답', async () => {
    const api = make();
    api.register('GET /api/demo/items/:id', (req) => ok(req.params.id));
    const r = await api.request('GET /api/demo/items/%E0%A4%A');
    expect(isApiError(r) && r.error.code).toBe('INVALID_PATH');
  });
  it('패턴의 정규식 메타문자는 글자 그대로 비교한다', async () => {
    const api = make();
    api.register('GET /api/demo/v1.0/x', () => ok('dot'));
    expect(() => api.register('GET /api/demo/(paren)/:id', (req) => ok(req.params.id))).not.toThrow();
    expect(await api.request('GET /api/demo/v1.0/x')).toEqual({ data: 'dot' });
    const r = await api.request('GET /api/demo/v1X0/x');
    expect(isApiError(r) && r.error.code).toBe('NOT_FOUND');
    expect(await api.request('GET /api/demo/(paren)/3')).toEqual({ data: '3' });
  });
  it('쿼리는 첫 ? 에서만 나누고 #fragment 는 버린다', async () => {
    const api = make();
    api.register('GET /api/demo/items/:id', (req) => ok({ id: req.params.id, q: req.query.q }));
    expect(await api.request('GET /api/demo/items/7?q=a?b#frag')).toEqual({ data: { id: '7', q: 'a?b' } });
    expect(await api.request('GET /api/demo/items/8#frag')).toEqual({ data: { id: '8', q: undefined } });
  });
  it('잘못된 latencyMs 는 생성 시 오류', () => {
    const bad: [number, number][] = [[600, 100], [-1, 5], [0, Number.POSITIVE_INFINITY], [Number.NaN, 1]];
    for (const latencyMs of bad) expect(() => make({ latencyMs })).toThrow(RangeError);
  });
  it('잘못된 errorRate 는 생성 시 오류, 경계값 0·1 은 허용', () => {
    for (const errorRate of [Number.NaN, 2, -1, Number.POSITIVE_INFINITY]) expect(() => make({ errorRate })).toThrow(RangeError);
    for (const errorRate of [0, 1]) expect(() => make({ errorRate })).not.toThrow();
  });
  it('명시한 errorRate 는 시나리오와 무관하게 적용된다', async () => {
    const api = make({ scenario: 'normal', errorRate: 1 });
    api.register('GET /api/demo/x', () => ok(1));
    const r = await api.request('GET /api/demo/x');
    expect(isApiError(r) && r.error.code).toBe('SIMULATED_TIMEOUT');
  });
  it('실패 위치는 요청 순서로만 정해진다(완료 순서와 무관)', async () => {
    const pattern = async (stagger: boolean) => {
      const out: string[] = [];
      const api = createMockApi({
        seed: 7,
        scenario: 'error',
        store: createMemoryStore(),
        sleep: (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms / 20)),
      });
      api.register('GET /api/demo/:n', (req) => ok(req.params.n));
      const pending: Promise<void>[] = [];
      for (let i = 0; i < 12; i++) {
        pending.push(api.request(`GET /api/demo/${i}`).then((r) => void (out[i] = isApiError(r) ? 'E' : '.')));
        if (stagger) await new Promise((resolve) => setTimeout(resolve, 7));
      }
      await Promise.all(pending);
      return out.join('');
    };
    const burst = await pattern(false);
    expect(await pattern(true)).toBe(burst);
    expect(burst).toContain('E');
  });
});
