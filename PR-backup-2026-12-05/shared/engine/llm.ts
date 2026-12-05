import { createRandom, hashSeed } from '@synthetic/prng';

/**
 * LLM 인터페이스와 Mock 구현.
 * 실제 LLM provider 는 의도적으로 구현하지 않는다(승인 없는 외부 API 호출 금지).
 */
export interface LLMRequest { task: string; input: string; locale?: 'ko' | 'en'; context?: Record<string, unknown> }
export interface LLMResponse { output: string; data?: unknown; provider: string; simulated: boolean; latencyMs: number }
export interface LLMProvider { readonly name: string; complete(req: LLMRequest): Promise<LLMResponse> }
export type MockRule = (req: LLMRequest) => { output: string; data?: unknown };
export interface MockLLM extends LLMProvider { register(task: string, rule: MockRule): void; tasks(): string[] }
export interface MockLLMOptions { seed: number; latencyMs?: [number, number]; sleep?: (ms: number) => Promise<void> }

export function createMockLLM(opts: MockLLMOptions): MockLLM {
  const rules = new Map<string, MockRule>();
  const rng = createRandom(hashSeed(opts.seed, 'mock-llm'));
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const [min, max] = opts.latencyMs ?? [300, 1200];
  return {
    name: 'mock',
    register(task, rule) {
      if (rules.has(task)) throw new Error(`이미 등록된 task: ${task}`);
      rules.set(task, rule);
    },
    tasks() {
      return [...rules.keys()].sort();
    },
    async complete(req) {
      const rule = rules.get(req.task);
      if (!rule) throw new Error(`MockLLM: 등록되지 않은 task "${req.task}"`);
      const latencyMs = rng.int(min, max);
      await sleep(latencyMs);
      const r = rule(req);
      return { output: r.output, data: r.data, provider: 'mock', simulated: true, latencyMs };
    },
  };
}
