import { createRandom, hashSeed } from '@synthetic/prng';
import type { Scenario } from '@synthetic/scenarios';
import type { KeyValueStore } from './store';
import { MockApiError, type ApiErrorBody, type ApiResult, type Handler, type Method, type MockRequest } from './types';

const METHODS: readonly Method[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

interface Route { method: Method; regex: RegExp; keys: string[]; handler: Handler }

export interface MockApiOptions {
  seed: number;
  scenario: Scenario;
  store: KeyValueStore;
  /** [최소, 최대] 지연(ms). 유한한 수이고 0 ≤ 최소 ≤ 최대 여야 한다. 기본 [100, 600]. */
  latencyMs?: [number, number];
  /**
   * 시뮬레이션 타임아웃 비율(유한한 0~1, 벗어나면 생성 시 RangeError). 지정하면 시나리오와 무관하게(normal 포함) 항상 적용된다.
   * 생략하면 error 시나리오에서 0.2, 그 밖에는 0.
   */
  errorRate?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface MockApi {
  readonly scenario: Scenario;
  setScenario(s: Scenario): void;
  register(spec: string, handler: Handler): void;
  request<T>(spec: string, body?: unknown): Promise<ApiResult<T>>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function parseSpec(spec: string): { method: Method; url: string } {
  const [m, url, ...rest] = spec.trim().split(/\s+/);
  if (!METHODS.includes(m as Method) || !url || rest.length > 0) {
    throw new MockApiError('INVALID_SPEC', `잘못된 요청 형식: ${spec}`);
  }
  return { method: m as Method, url };
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `/:name` 은 경로 파라미터, 나머지 글자는 정규식 메타문자를 이스케이프해 글자 그대로 비교한다. */
function compile(pattern: string): { regex: RegExp; keys: string[] } {
  const keys: string[] = [];
  const src = pattern
    .split(/(\/:[A-Za-z0-9_]+)/)
    .map((part, i) => {
      if (i % 2 === 0) return escapeRegex(part);
      keys.push(part.slice(2));
      return '/([^/]+)';
    })
    .join('');
  return { regex: new RegExp(`^${src}$`), keys };
}

/** 첫 `?` 에서만 경로와 쿼리를 나누고 `#fragment` 는 버린다. */
function splitUrl(url: string): { path: string; qs: string } {
  const hash = url.indexOf('#');
  const noHash = hash >= 0 ? url.slice(0, hash) : url;
  const q = noHash.indexOf('?');
  return q >= 0 ? { path: noHash.slice(0, q), qs: noHash.slice(q + 1) } : { path: noHash, qs: '' };
}

function toError(e: unknown): ApiErrorBody {
  if (e instanceof MockApiError) return { error: { code: e.code, message: e.message } };
  return { error: { code: 'INTERNAL', message: e instanceof Error ? e.message : String(e) } };
}

const INVALID_PATH: ApiErrorBody = { error: { code: 'INVALID_PATH', message: 'Mock API 경로는 /api/ 로 시작해야 합니다' } };

export function createMockApi(opts: MockApiOptions): MockApi {
  const routes: Route[] = [];
  let scenario = opts.scenario;
  const rng = createRandom(hashSeed(opts.seed, 'mock-api'));
  const sleep = opts.sleep ?? defaultSleep;
  const [minMs, maxMs] = opts.latencyMs ?? [100, 600];
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs) || minMs < 0 || maxMs < minMs) {
    throw new RangeError(`latencyMs 는 0 ≤ 최소 ≤ 최대 인 유한한 수여야 합니다: [${minMs}, ${maxMs}]`);
  }
  if (opts.errorRate !== undefined && !(Number.isFinite(opts.errorRate) && opts.errorRate >= 0 && opts.errorRate <= 1)) {
    throw new RangeError(`errorRate 는 0 ≤ x ≤ 1 인 유한한 수여야 합니다: ${opts.errorRate}`);
  }

  return {
    get scenario() {
      return scenario;
    },
    setScenario(s) {
      scenario = s;
    },
    register(spec, handler) {
      const { method, url } = parseSpec(spec);
      if (!url.startsWith('/api/')) throw new MockApiError('INVALID_PATH', INVALID_PATH.error.message);
      routes.push({ method, handler, ...compile(url) });
    },
    async request<T>(spec: string, body?: unknown): Promise<ApiResult<T>> {
      let parsed: { method: Method; url: string };
      try {
        parsed = parseSpec(spec);
      } catch (e) {
        return toError(e);
      }
      const { path, qs } = splitUrl(parsed.url);
      if (!path.startsWith('/api/')) return INVALID_PATH;
      // 지연과 실패 여부를 대기 전에 함께 뽑아, 결과가 완료 순서가 아니라 요청 순서로만 정해지게 한다.
      const waitMs = rng.int(minMs, maxMs);
      const errorRate = opts.errorRate ?? (scenario === 'error' ? 0.2 : 0);
      const simulatedTimeout = rng.next() < errorRate;
      await sleep(waitMs);
      if (simulatedTimeout) {
        return { error: { code: 'SIMULATED_TIMEOUT', message: '시뮬레이션된 타임아웃입니다' } };
      }
      for (const route of routes) {
        if (route.method !== parsed.method) continue;
        const m = route.regex.exec(path);
        if (!m) continue;
        let params: Record<string, string>;
        try {
          params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        } catch {
          return { error: { code: 'INVALID_PATH', message: `잘못된 퍼센트 인코딩: ${path}` } };
        }
        const req: MockRequest = { method: parsed.method, path, params, query: Object.fromEntries(new URLSearchParams(qs)), body };
        try {
          return (await route.handler(req, { seed: opts.seed, scenario, store: opts.store })) as ApiResult<T>;
        } catch (e) {
          return toError(e);
        }
      }
      return { error: { code: 'NOT_FOUND', message: `등록되지 않은 경로: ${parsed.method} ${path}` } };
    },
  };
}
