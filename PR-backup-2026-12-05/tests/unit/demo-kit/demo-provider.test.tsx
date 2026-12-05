// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { callApi } from '@shared/demo-kit/callApi';
import { DEMO_META_KEY, DemoProvider, useDemoWorld, type RegisterHandlers } from '@shared/demo-kit/DemoProvider';
import { MAX_SEED } from '@shared/demo-kit/seed';
import { useApi } from '@shared/demo-kit/useApi';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import { MockApiError, ok } from '@shared/mock-api/types';

const fast = { latencyMs: [0, 0] as [number, number], sleep: async () => {} };
const register: RegisterHandlers = (api) => api.register('GET /api/kit-test/ctx', (_req, ctx) => ok(`${ctx.seed}:${ctx.scenario}`));

function Probe() {
  const demo = useDemoWorld();
  const { search } = useLocation();
  const [answer, setAnswer] = useState('');
  return (
    <div>
      <p data-testid="state">{`${demo.seed}|${demo.scenario}|${demo.ready ? 'ready' : 'wait'}|${search}`}</p>
      <p data-testid="answer">{answer}</p>
      <button onClick={() => demo.setSeed(9)}>seed9</button>
      <button onClick={() => demo.setScenario('error')}>error</button>
      <button onClick={() => void demo.regenerate()}>regen</button>
      <button onClick={() => void demo.reset()}>reset</button>
      <button onClick={() => void callApi<string>(demo.api, 'GET /api/kit-test/ctx').then(setAnswer)}>call</button>
    </div>
  );
}

function setup(url: string, store: KeyValueStore = createMemoryStore()) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <DemoProvider demoId="kit-test" register={register} store={store} apiOptions={fast}>
        <Probe />
      </DemoProvider>
    </MemoryRouter>,
  );
  return store;
}
const state = () => screen.getByTestId('state').textContent;

describe('DemoProvider', () => {
  it('URL 의 seed·scenario 를 읽고 API 컨텍스트에 전달한다', async () => {
    setup('/demo/kit-test?seed=7&scenario=empty');
    await waitFor(() => expect(state()).toBe('7|empty|ready|?seed=7&scenario=empty'));
    fireEvent.click(screen.getByText('call'));
    await waitFor(() => expect(screen.getByTestId('answer').textContent).toBe('7:empty'));
  });
  it('잘못된 값은 기본 시드·정상 시나리오', async () => {
    setup('/demo/kit-test?seed=abc&scenario=boom');
    await waitFor(() => expect(state()).toBe('42|normal|ready|?seed=abc&scenario=boom'));
  });
  it('같은 시드는 데이터를 유지하고, 시드를 바꾸면 비운다', async () => {
    const store = createMemoryStore();
    await store.set(DEMO_META_KEY, { seed: 7, scenario: 'normal' });
    await store.set('x', 1);
    setup('/demo/kit-test?seed=7', store);
    await waitFor(() => expect(state()).toBe('7|normal|ready|?seed=7'));
    expect(await store.get('x')).toBe(1);
    fireEvent.click(screen.getByText('seed9'));
    await waitFor(() => expect(state()).toBe('9|normal|ready|?seed=9'));
    await waitFor(async () => expect(await store.get(DEMO_META_KEY)).toEqual({ seed: 9, scenario: 'normal' }));
    expect(await store.get('x')).toBeUndefined();
  });
  it('시나리오 변경은 URL 에 남는다', async () => {
    setup('/demo/kit-test');
    await waitFor(() => expect(state()).toBe('42|normal|ready|'));
    fireEvent.click(screen.getByText('error'));
    await waitFor(() => expect(state()).toBe('42|error|ready|?scenario=error'));
  });
  it('재생성은 시드를 유지하고 데이터를 비운다', async () => {
    const store = setup('/demo/kit-test?seed=5');
    await waitFor(() => expect(state()).toBe('5|normal|ready|?seed=5'));
    await store.set('x', 1);
    fireEvent.click(screen.getByText('regen'));
    await waitFor(async () => expect(await store.get('x')).toBeUndefined());
    await waitFor(() => expect(state()).toBe('5|normal|ready|?seed=5'));
  });
  it('초기화는 기본 시드·정상 시나리오로 돌아가고 URL 파라미터를 지운다', async () => {
    const store = setup('/demo/kit-test?seed=5&scenario=error');
    await waitFor(() => expect(state()).toBe('5|error|ready|?seed=5&scenario=error'));
    await store.set('x', 1);
    fireEvent.click(screen.getByText('reset'));
    await waitFor(() => expect(state()).toBe('42|normal|ready|'));
    expect(await store.get('x')).toBeUndefined();
    expect(await store.keys()).toEqual([DEMO_META_KEY]);
  });
  it('Provider 밖에서 쓰면 오류', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() =>
      render(
        <MemoryRouter>
          <Probe />
        </MemoryRouter>,
      ),
    ).toThrow(/DemoProvider/);
    spy.mockRestore();
  });
  it('잘못된 시드(정수 아님·범위 밖)는 무시한다', async () => {
    function Seeds() {
      const demo = useDemoWorld();
      const { search } = useLocation();
      return (
        <div>
          <p data-testid="search">{search}</p>
          <button onClick={() => demo.setSeed(-1)}>neg</button>
          <button onClick={() => demo.setSeed(1.5)}>frac</button>
          <button onClick={() => demo.setSeed(MAX_SEED + 1)}>big</button>
          <button onClick={() => demo.setSeed(MAX_SEED)}>max</button>
        </div>
      );
    }
    render(
      <MemoryRouter initialEntries={['/demo/kit-test?seed=5']}>
        <DemoProvider demoId="kit-test" register={register} store={createMemoryStore()} apiOptions={fast}>
          <Seeds />
        </DemoProvider>
      </MemoryRouter>,
    );
    for (const name of ['neg', 'frac', 'big']) fireEvent.click(screen.getByText(name));
    expect(screen.getByTestId('search').textContent).toBe('?seed=5');
    fireEvent.click(screen.getByText('max'));
    await waitFor(() => expect(screen.getByTestId('search').textContent).toBe(`?seed=${MAX_SEED}`));
  });
  it('A→B→A 로 빠르게 바꿔도 B 의 비우기가 끝나기 전에는 준비되지 않고, 끝나면 메타는 A 다', async () => {
    const base = createMemoryStore();
    let gate: Promise<void> | null = null;
    let release = () => {};
    const store: KeyValueStore = {
      ...base,
      clear: async () => {
        if (gate) await gate;
        await base.clear();
      },
    };
    function Switch() {
      const demo = useDemoWorld();
      const { search } = useLocation();
      return (
        <div>
          <p data-testid="state">{`${demo.seed}|${demo.ready ? 'ready' : 'wait'}|${search}`}</p>
          <button onClick={() => demo.setSeed(9)}>to9</button>
          <button onClick={() => demo.setSeed(5)}>to5</button>
        </div>
      );
    }
    render(
      <MemoryRouter initialEntries={['/demo/kit-test?seed=5']}>
        <DemoProvider demoId="kit-test" register={register} store={store} apiOptions={fast}>
          <Switch />
        </DemoProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(state()).toBe('5|ready|?seed=5'));
    gate = new Promise<void>((r) => (release = r));
    fireEvent.click(screen.getByText('to9'));
    await waitFor(() => expect(state()).toBe('9|wait|?seed=9'));
    fireEvent.click(screen.getByText('to5'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(state()).toBe('5|wait|?seed=5');
    gate = null;
    release();
    await waitFor(() => expect(state()).toBe('5|ready|?seed=5'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(await store.get(DEMO_META_KEY)).toEqual({ seed: 5, scenario: 'normal' });
    expect(state()).toBe('5|ready|?seed=5');
  });
  it('재생성 중 저장소 오류: 오류를 알리되 준비 상태로 돌아온다', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const base = createMemoryStore();
    let fail = false;
    const store: KeyValueStore = {
      ...base,
      clear: async () => {
        if (fail) throw new Error('boom');
        await base.clear();
      },
    };
    let outcome = '';
    function Regen() {
      const demo = useDemoWorld();
      return (
        <div>
          <p data-testid="ready">{String(demo.ready)}</p>
          <button
            onClick={() => {
              fail = true;
              demo.regenerate().then(
                () => (outcome = 'resolved'),
                () => (outcome = 'rejected'),
              );
            }}
          >
            regen
          </button>
        </div>
      );
    }
    render(
      <MemoryRouter initialEntries={['/demo/kit-test']}>
        <DemoProvider demoId="kit-test" register={register} store={store} apiOptions={fast}>
          <Regen />
        </DemoProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('ready').textContent).toBe('true'));
    fireEvent.click(screen.getByText('regen'));
    await waitFor(() => expect(outcome).toBe('rejected'));
    expect(screen.getByTestId('ready').textContent).toBe('true');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
  it('시나리오를 바꾸면 저장소를 비운 뒤에야 본문이 새 API 로 조회한다(첫 조회 1회 실패가 보인다)', async () => {
    interface St { seed: number; scenario: string; failed: boolean }
    const failOnce: RegisterHandlers = (api) =>
      api.register('GET /api/kit-test/board', async (_req, ctx) => {
        let s = await ctx.store.get<St>('state');
        if (!s || s.seed !== ctx.seed || s.scenario !== ctx.scenario) s = { seed: ctx.seed, scenario: ctx.scenario, failed: false };
        if (ctx.scenario === 'error' && !s.failed) {
          await ctx.store.set('state', { ...s, failed: true });
          throw new MockApiError('SIMULATED_FAILURE', 'x');
        }
        await ctx.store.set('state', s);
        return ok('data');
      });
    const seen: string[] = [];
    function Board() {
      const demo = useDemoWorld();
      const r = useApi(() => callApi<string>(demo.api, 'GET /api/kit-test/board'), [demo.api, demo.version]);
      seen.push(`${demo.scenario}:${r.status}`);
      return <p data-testid="board">{`${demo.scenario}:${r.status}`}</p>;
    }
    function Gate() {
      const demo = useDemoWorld();
      return (
        <div>
          <button onClick={() => demo.setScenario('error')}>to-error</button>
          {demo.ready ? <Board /> : <p>wait</p>}
        </div>
      );
    }
    render(
      <MemoryRouter initialEntries={['/demo/kit-test']}>
        <DemoProvider demoId="kit-test" register={failOnce} store={createMemoryStore()} apiOptions={{ latencyMs: [5, 5], errorRate: 0 }}>
          <Gate />
        </DemoProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('board').textContent).toBe('normal:success'));
    seen.length = 0;
    fireEvent.click(screen.getByText('to-error'));
    await waitFor(() => expect(screen.getByTestId('board').textContent).toBe('error:error'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.getByTestId('board').textContent).toBe('error:error');
    expect(seen).not.toContain('error:success');
  });
});
