// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DemoProvider, useDemoWorld } from '@shared/demo-kit/DemoProvider';
import type { JobRun } from '@shared/engine/job-runner';
import { createMemoryStore } from '@shared/mock-api/store';
import { LC_ID } from '../domain';
import { createLaunchCalendarLLM, registerLaunchCalendar } from '../handlers';
import { useSync, type SyncHandle } from '../src/useSync';
import { FAST_API, FAST_LLM, NOW, gatedSleep } from './helpers';

let handle: SyncHandle | null = null;
function Probe() {
  const demo = useDemoWorld();
  const sync = useSync(0);
  handle = sync;
  return <p data-testid="ready">{String(demo.ready)}</p>;
}

describe('useSync', () => {
  it('빠르게 두 번 불러도 실행은 한 번(같은 runIndex 중복 실행 방지)', async () => {
    render(
      <MemoryRouter initialEntries={['/demo/launch-calendar?seed=42&scenario=empty']}>
        <DemoProvider
          demoId={LC_ID}
          store={createMemoryStore()}
          apiOptions={FAST_API}
          register={(api, { seed }) => registerLaunchCalendar(api, { llm: createLaunchCalendarLLM(seed, FAST_LLM), now: () => NOW })}
        >
          <Probe />
        </DemoProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('ready').textContent).toBe('true'));
    let results: (JobRun | null)[] = [];
    await act(async () => {
      const first = handle!.run();
      const second = handle!.run();
      results = await Promise.all([first, second]);
    });
    expect(results.filter((r) => r !== null)).toHaveLength(1);
    expect(results[1]).toBeNull();
    await waitFor(() => expect(handle!.history.data).toHaveLength(1));
    expect(handle!.running).toBe(false);
  });

  it('store 만 바뀌어 중단된 실행은 running 에 남지 않는다', async () => {
    const gate = gatedSleep();
    const apiOptions = { ...FAST_API, sleep: gate.sleep };
    const register = (api: Parameters<typeof registerLaunchCalendar>[0], { seed }: { seed: number }) =>
      registerLaunchCalendar(api, { llm: createLaunchCalendarLLM(seed, FAST_LLM), now: () => NOW });
    const ui = (store: ReturnType<typeof createMemoryStore>) => (
      <MemoryRouter initialEntries={['/demo/launch-calendar?seed=42&scenario=empty']}>
        <DemoProvider demoId={LC_ID} store={store} apiOptions={apiOptions} register={register}>
          <Probe />
        </DemoProvider>
      </MemoryRouter>
    );
    const { rerender } = render(ui(createMemoryStore()));
    await waitFor(() => expect(screen.getByTestId('ready').textContent).toBe('true'));
    gate.hold(0); // 다음 API 요청(동기화 POST) 하나를 붙잡는다
    let pending!: Promise<JobRun | null>;
    act(() => {
      pending = handle!.run();
    });
    await waitFor(() => expect(gate.isHeld()).toBe(true));
    await waitFor(() => expect(handle!.running).toBe(true));
    rerender(ui(createMemoryStore())); // seed 는 그대로, store 만 바뀜 → api 가 바뀌어 실행이 중단된다
    gate.open();
    let result: JobRun | null | undefined;
    await act(async () => {
      result = await pending;
    });
    expect(result).toBeNull();
    await waitFor(() => expect(handle!.running).toBe(false));
    expect(handle!.live).toBeNull();
  });
});
