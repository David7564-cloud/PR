import type { Scenario } from '@synthetic/scenarios';
import type { KeyValueStore } from './store';

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export interface ApiSuccess<T> { data: T; meta?: Record<string, unknown> }
export interface ApiErrorBody { error: { code: string; message: string } }
export type ApiResult<T> = ApiSuccess<T> | ApiErrorBody;
export interface MockRequest { method: Method; path: string; params: Record<string, string>; query: Record<string, string>; body: unknown }
export interface HandlerContext { seed: number; scenario: Scenario; store: KeyValueStore }
export type Handler = (req: MockRequest, ctx: HandlerContext) => ApiResult<unknown> | Promise<ApiResult<unknown>>;

export class MockApiError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'MockApiError';
    this.code = code;
  }
}

export function isApiError<T>(r: ApiResult<T>): r is ApiErrorBody {
  return 'error' in r;
}

export function ok<T>(data: T, meta?: Record<string, unknown>): ApiSuccess<T> {
  return meta ? { data, meta } : { data };
}
