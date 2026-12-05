import { describe, expect, it } from 'vitest';
import { createMockLLM } from '@shared/engine/llm';

const noSleep = async () => {};

describe('MockLLM', () => {
  it('등록된 규칙으로 결정적 응답', async () => {
    const llm = createMockLLM({ seed: 1, sleep: noSleep });
    llm.register('echo', (req) => ({ output: `echo:${req.input}`, data: { len: req.input.length } }));
    const r = await llm.complete({ task: 'echo', input: 'hi' });
    expect(r).toMatchObject({ output: 'echo:hi', data: { len: 2 }, provider: 'mock', simulated: true });
    expect(r.latencyMs >= 300 && r.latencyMs <= 1200).toBe(true);
    expect(llm.tasks()).toEqual(['echo']);
  });
  it('미등록 task 와 중복 등록은 오류', async () => {
    const llm = createMockLLM({ seed: 1, sleep: noSleep });
    await expect(llm.complete({ task: 'none', input: '' })).rejects.toThrow('등록되지 않은 task');
    llm.register('a', () => ({ output: '' }));
    expect(() => llm.register('a', () => ({ output: '' }))).toThrow('이미 등록된 task');
  });
  it('지연 수열이 시드로 결정된다', async () => {
    const seq = async () => {
      const llm = createMockLLM({ seed: 5, sleep: noSleep });
      llm.register('t', () => ({ output: '' }));
      const a = await llm.complete({ task: 't', input: '' });
      const b = await llm.complete({ task: 't', input: '' });
      return [a.latencyMs, b.latencyMs];
    };
    expect(await seq()).toEqual(await seq());
  });
});
