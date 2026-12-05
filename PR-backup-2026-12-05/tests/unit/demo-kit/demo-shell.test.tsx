// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { DemoShell, type AddResult } from '@shared/demo-kit/DemoShell';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { MAX_SEED } from '@shared/demo-kit/seed';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';

const fast = { latencyMs: [0, 0] as [number, number], sleep: async () => {} };
const L = (s: string) => ({ ko: s, en: s });
const workflow = { input: L('in'), processing: L('proc'), agent: L('agent'), validation: L('val'), output: L('out'), feedback: L('fb') };

function Body() {
  const demo = useDemoWorld();
  return <p data-testid="body">{`seed ${demo.seed}`}</p>;
}
function renderShell(onAdd?: () => Promise<AddResult>, store: KeyValueStore = createMemoryStore()) {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={['/demo/kit-test?seed=5']}>
        <DemoShell demoId="kit-test" register={() => {}} store={store} apiOptions={fast} workflow={workflow} onAdd={onAdd}>
          <Body />
        </DemoShell>
      </MemoryRouter>
    </I18nProvider>,
  );
}

describe('DemoShell', () => {
  it('배너·툴바·How it works 와 준비된 뒤의 본문', async () => {
    renderShell();
    expect(screen.getByRole('note').textContent).toContain('seed 5');
    expect(screen.getByRole('group', { name: '데모 데이터 제어' })).toBeTruthy();
    expect(screen.getByText('동작 방식 (How it works)')).toBeTruthy();
    expect((await screen.findByTestId('body')).textContent).toBe('seed 5');
    expect(screen.queryByText('데이터 추가')).toBeNull();
  });
  it('데이터 추가: 돌려준 문구로 성공 토스트', async () => {
    const onAdd = vi.fn(async () => '추가했어요');
    renderShell(onAdd);
    await screen.findByTestId('body');
    fireEvent.click(screen.getByText('데이터 추가'));
    expect(await screen.findByText('추가했어요')).toBeTruthy();
    expect(onAdd).toHaveBeenCalledTimes(1);
  });
  it('데이터 추가: { message, kind } 를 돌려주면 그 종류의 토스트(예: 전제 조건 안내는 정보)', async () => {
    renderShell(async () => ({ message: '먼저 등록하세요', kind: 'info' as const }));
    await screen.findByTestId('body');
    fireEvent.click(screen.getByText('데이터 추가'));
    const toast = (await screen.findByText('먼저 등록하세요')).closest('[data-testid="toast"]');
    expect(toast?.className).toContain('toast-info');
  });
  it('데이터 추가 실패는 오류 토스트', async () => {
    renderShell(async () => {
      throw new Error('x');
    });
    await screen.findByTestId('body');
    fireEvent.click(screen.getByText('데이터 추가'));
    expect(await screen.findByText('데이터를 추가하지 못했습니다. 다시 시도하세요.')).toBeTruthy();
  });
  it('데이터 추가가 처리 중일 때 시드를 바꾸면 늦게 온 결과(성공·실패)를 알리지 않는다', async () => {
    const settle: Array<() => void> = [];
    let calls = 0;
    renderShell(
      () =>
        new Promise<string>((resolve, reject) => {
          calls += 1;
          settle.push(calls === 1 ? () => resolve('추가했어요') : () => reject(new Error('late')));
        }),
    );
    await screen.findByTestId('body');
    const seed = screen.getByLabelText('시드');
    for (const next of ['6', '7']) {
      fireEvent.click(screen.getByText('데이터 추가'));
      await waitFor(() => expect(settle).toHaveLength(next === '6' ? 1 : 2));
      fireEvent.change(seed, { target: { value: next } });
      fireEvent.keyDown(seed, { key: 'Enter' });
      await waitFor(() => expect(screen.getByTestId('body').textContent).toBe(`seed ${next}`));
      settle[settle.length - 1]();
      await new Promise((r) => setTimeout(r, 30));
      await waitFor(() => expect((screen.getByText('데이터 추가') as HTMLButtonElement).disabled).toBe(false));
    }
    expect(screen.queryByText('추가했어요')).toBeNull();
    expect(screen.queryByText('데이터를 추가하지 못했습니다. 다시 시도하세요.')).toBeNull();
  });
  it('저장소가 준비되기 전에는 데이터 추가를 막는다', () => {
    const base = createMemoryStore();
    const pending: KeyValueStore = { ...base, get: () => new Promise(() => {}) };
    renderShell(async () => 'x', pending);
    expect((screen.getByText('데이터 추가') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('body')).toBeNull();
  });
  it('재생성·초기화가 진행되는 동안에는 두 버튼을 막고, 시드 입력에 최대값이 있다', async () => {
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
    renderShell(undefined, store);
    await screen.findByTestId('body');
    expect((screen.getByLabelText('시드') as HTMLInputElement).max).toBe(String(MAX_SEED));
    const regen = screen.getByText('재생성') as HTMLButtonElement;
    const reset = screen.getByText('초기화') as HTMLButtonElement;
    expect(regen.disabled).toBe(false);
    gate = new Promise<void>((r) => (release = r));
    fireEvent.click(regen);
    await waitFor(() => expect(regen.disabled).toBe(true));
    expect(reset.disabled).toBe(true);
    gate = null;
    release();
    await waitFor(() => expect(regen.disabled).toBe(false));
    expect(reset.disabled).toBe(false);
    expect(await screen.findByTestId('body')).toBeTruthy();
  });
  it('재생성 실패는 오류 토스트로 알리고 본문은 다시 보인다', async () => {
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
    renderShell(undefined, store);
    await screen.findByTestId('body');
    fail = true;
    fireEvent.click(screen.getByText('재생성'));
    expect(await screen.findByText('데이터를 다시 만들지 못했습니다. 다시 시도하세요.')).toBeTruthy();
    expect(await screen.findByTestId('body')).toBeTruthy();
    spy.mockRestore();
  });
});
