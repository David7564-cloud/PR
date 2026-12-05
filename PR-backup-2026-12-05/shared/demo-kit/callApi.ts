import type { MockApi } from '@shared/mock-api/router';
import { isApiError, MockApiError } from '@shared/mock-api/types';

/** Mock API 를 호출해 성공이면 data 를, 실패면 MockApiError 를 던진다. */
export async function callApi<T>(api: MockApi, spec: string, body?: unknown): Promise<T> {
  const r = await api.request<T>(spec, body);
  if (isApiError(r)) throw new MockApiError(r.error.code, r.error.message);
  return r.data;
}

/** 어떤 오류든 MockApiError 로 맞춘다. 알 수 없는 오류는 INTERNAL. */
export function toMockApiError(e: unknown): MockApiError {
  if (e instanceof MockApiError) return e;
  return new MockApiError('INTERNAL', e instanceof Error ? e.message : String(e));
}

export function errorCode(e: unknown): string {
  return toMockApiError(e).code;
}
