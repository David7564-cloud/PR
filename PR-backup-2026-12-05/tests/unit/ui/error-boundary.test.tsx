// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '@shared/components/ErrorBoundary';

function Boom({ fail }: { fail: boolean }) {
  if (fail) throw new Error('boom');
  return <p>정상</p>;
}

function Harness() {
  const [fail, setFail] = useState(true);
  return (
    <ErrorBoundary
      fallback={(reset) => (
        <button
          onClick={() => {
            setFail(false);
            reset();
          }}
        >
          복구
        </button>
      )}
    >
      <Boom fail={fail} />
    </ErrorBoundary>
  );
}

describe('ErrorBoundary', () => {
  it('오류 시 fallback, reset 후 정상 렌더', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Harness />);
    fireEvent.click(screen.getByText('복구'));
    expect(screen.getByText('정상')).toBeTruthy();
    spy.mockRestore();
  });
});
