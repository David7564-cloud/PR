import { describe, expect, it } from 'vitest';

describe('테스트 환경', () => {
  it('fake-indexeddb 가 로드된다', () => {
    expect(typeof indexedDB).toBe('object');
  });
});
