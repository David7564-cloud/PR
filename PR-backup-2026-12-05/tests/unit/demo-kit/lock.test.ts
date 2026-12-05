import { describe, expect, it } from 'vitest';
import { locked } from '@shared/demo-kit/lock';

const tick = () => new Promise<void>((r) => setTimeout(r, 1));

describe('locked', () => {
  it('같은 키의 작업은 시작 순서대로 하나씩 실행한다', async () => {
    const key = {};
    const log: string[] = [];
    const task = (name: string) => async () => {
      log.push(`${name}:start`);
      await tick();
      log.push(`${name}:end`);
      return name;
    };
    const results = await Promise.all([locked(key, task('a')), locked(key, task('b')), locked(key, task('c'))]);
    expect(results).toEqual(['a', 'b', 'c']);
    expect(log).toEqual(['a:start', 'a:end', 'b:start', 'b:end', 'c:start', 'c:end']);
  });
  it('앞 작업이 실패해도 다음 작업은 실행되고, 실패는 그 호출자에게만 간다', async () => {
    const key = {};
    const first = locked(key, async () => {
      throw new Error('boom');
    });
    const second = locked(key, async () => 'ok');
    await expect(first).rejects.toThrow('boom');
    await expect(second).resolves.toBe('ok');
  });
  it('다른 키는 서로 기다리지 않는다', async () => {
    const log: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = locked({}, async () => {
      await gate;
      log.push('slow');
    });
    await locked({}, async () => log.push('fast'));
    release();
    await slow;
    expect(log).toEqual(['fast', 'slow']);
  });
});
