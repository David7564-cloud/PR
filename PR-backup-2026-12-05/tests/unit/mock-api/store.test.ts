import { describe, expect, it } from 'vitest';
import { createIdbStore, createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';

async function contract(store: KeyValueStore) {
  await store.clear();
  await store.set('a', { n: 1 });
  expect(await store.get<{ n: number }>('a')).toEqual({ n: 1 });
  expect(await store.get('none')).toBeUndefined();
  await store.set('b', [1, 2]);
  expect((await store.keys()).sort()).toEqual(['a', 'b']);
  await store.delete('a');
  expect(await store.keys()).toEqual(['b']);
  await store.clear();
  expect(await store.keys()).toEqual([]);
}

describe('KeyValueStore', () => {
  it('memory 계약', async () => contract(createMemoryStore()));
  it('idb 계약', async () => contract(createIdbStore('test-a')));
  it('memory 는 복사본을 돌려준다', async () => {
    const s = createMemoryStore();
    const v = { n: 1 };
    await s.set('a', v);
    v.n = 2;
    expect(await s.get('a')).toEqual({ n: 1 });
  });
  it('idb 네임스페이스는 분리된다', async () => {
    const a = createIdbStore('ns-a');
    const b = createIdbStore('ns-b');
    await a.set('k', 1);
    expect(await b.get('k')).toBeUndefined();
  });
  it('잘못된 네임스페이스는 오류', () => {
    expect(() => createIdbStore('Bad Name')).toThrow();
  });
});
