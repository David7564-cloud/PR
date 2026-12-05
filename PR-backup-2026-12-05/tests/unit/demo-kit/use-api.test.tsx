// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useApi } from '@shared/demo-kit/useApi';
import { MockApiError } from '@shared/mock-api/types';

function View({ load, dep = 0 }: { load: () => Promise<string>; dep?: number }) {
  const r = useApi(load, [dep]);
  return (
    <div>
      <p data-testid="s">{`${r.status}|${r.data ?? '-'}|${r.error?.code ?? '-'}`}</p>
      <button onClick={r.retry}>retry</button>
    </div>
  );
}
const text = () => screen.getByTestId('s').textContent;

describe('useApi', () => {
  it('성공', async () => {
    render(<View load={async () => 'a'} />);
    expect(text()).toBe('loading|-|-');
    await waitFor(() => expect(text()).toBe('success|a|-'));
  });
  it('오류 후 다시 시도', async () => {
    let n = 0;
    const load = async () => {
      n += 1;
      if (n === 1) throw new MockApiError('SIMULATED_TIMEOUT', 'x');
      return 'ok';
    };
    render(<View load={load} />);
    await waitFor(() => expect(text()).toBe('error|-|SIMULATED_TIMEOUT'));
    fireEvent.click(screen.getByText('retry'));
    await waitFor(() => expect(text()).toBe('success|ok|-'));
  });
  it('deps 가 바뀌면 다시 부르고, 그동안 이전 데이터를 유지한다', async () => {
    const load = vi.fn(async () => 'v');
    const { rerender } = render(<View load={load} dep={1} />);
    await waitFor(() => expect(text()).toBe('success|v|-'));
    rerender(<View load={load} dep={2} />);
    expect(text()).toBe('loading|v|-');
    await waitFor(() => expect(text()).toBe('success|v|-'));
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('MockApiError 가 아닌 오류와 동기 throw 는 INTERNAL', async () => {
    render(
      <View
        load={() => {
          throw new Error('sync');
        }}
      />,
    );
    await waitFor(() => expect(text()).toBe('error|-|INTERNAL'));
  });
  it('StrictMode 에서도 마운트 때 load 를 한 번만 부른다', async () => {
    const load = vi.fn(async () => 'once');
    render(
      <StrictMode>
        <View load={load} />
      </StrictMode>,
    );
    await waitFor(() => expect(text()).toBe('success|once|-'));
    expect(load).toHaveBeenCalledTimes(1);
  });
});
