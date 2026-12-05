import { describe, expect, it } from 'vitest';
import { callApi, errorCode, toMockApiError } from '@shared/demo-kit/callApi';
import { createMockApi } from '@shared/mock-api/router';
import { createMemoryStore } from '@shared/mock-api/store';
import { MockApiError, ok } from '@shared/mock-api/types';

const make = () => {
  const api = createMockApi({ seed: 1, scenario: 'normal', store: createMemoryStore(), latencyMs: [0, 0], sleep: async () => {} });
  api.register('GET /api/kit/ok', () => ok({ v: 1 }));
  api.register('GET /api/kit/bad', () => {
    throw new MockApiError('BAD', 'bad');
  });
  return api;
};

describe('callApi', () => {
  it('성공이면 data 를 돌려준다', async () => {
    expect(await callApi(make(), 'GET /api/kit/ok')).toEqual({ v: 1 });
  });
  it('실패면 MockApiError 를 던진다', async () => {
    await expect(callApi(make(), 'GET /api/kit/bad')).rejects.toMatchObject({ name: 'MockApiError', code: 'BAD' });
    await expect(callApi(make(), 'GET /api/kit/none')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('errorCode·toMockApiError 는 모르는 오류를 INTERNAL 로 본다', () => {
    expect(errorCode(new MockApiError('A', 'a'))).toBe('A');
    expect(errorCode(new Error('x'))).toBe('INTERNAL');
    expect(toMockApiError('boom')).toMatchObject({ code: 'INTERNAL', message: 'boom' });
  });
});
