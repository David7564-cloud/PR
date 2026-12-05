// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from '@shared/components/Toast';
import { I18nProvider } from '@shared/i18n/I18nProvider';

function Trigger() {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.show('저장됨', 'success')}>ok</button>
      <button onClick={() => toast.show('실패', 'error')}>bad</button>
    </>
  );
}
const wrap = () =>
  render(
    <I18nProvider>
      <ToastProvider timeoutMs={1000}>
        <Trigger />
      </ToastProvider>
    </I18nProvider>,
  );

describe('Toast', () => {
  it('polite 영역에 표시하고 시간이 지나면 사라진다', () => {
    vi.useFakeTimers();
    try {
      wrap();
      fireEvent.click(screen.getByText('ok'));
      const region = screen.getByRole('status');
      expect(region.getAttribute('aria-live')).toBe('polite');
      expect(region.textContent).toContain('저장됨');
      expect(screen.getByText('저장됨').closest('.toast')?.className).toContain('toast-success');
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.queryByText('저장됨')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it('닫기 버튼으로 바로 닫는다', () => {
    wrap();
    fireEvent.click(screen.getByText('bad'));
    expect(screen.getByText('실패').closest('.toast')?.className).toContain('toast-error');
    fireEvent.click(screen.getByRole('button', { name: '알림 닫기' }));
    expect(screen.queryByText('실패')).toBeNull();
  });
  it('오류 알림은 닫을 때까지 남는다', () => {
    vi.useFakeTimers();
    try {
      wrap();
      fireEvent.click(screen.getByText('bad'));
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByText('실패')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
  it('마우스를 올리거나 포커스가 있으면 시간을 멈추고, 벗어나면 남은 시간만큼 더 보인다', () => {
    vi.useFakeTimers();
    try {
      wrap();
      fireEvent.click(screen.getByText('ok'));
      const region = screen.getByRole('status');
      act(() => {
        vi.advanceTimersByTime(600);
      });
      fireEvent.mouseEnter(region);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByText('저장됨')).toBeTruthy();
      fireEvent.focusIn(screen.getByRole('button', { name: '알림 닫기' }));
      fireEvent.mouseLeave(region);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByText('저장됨')).toBeTruthy();
      fireEvent.focusOut(screen.getByRole('button', { name: '알림 닫기' }));
      act(() => {
        vi.advanceTimersByTime(399);
      });
      expect(screen.getByText('저장됨')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.queryByText('저장됨')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it('포커스가 있던 알림이 닫혀 사라지면 멈춤을 풀어 남은 알림 시간이 다시 흐른다', () => {
    vi.useFakeTimers();
    try {
      wrap();
      fireEvent.click(screen.getByText('bad'));
      fireEvent.click(screen.getByText('ok'));
      const close = screen.getByText('실패').closest('.toast')!.querySelector('button')!;
      close.focus();
      expect(document.activeElement).toBe(close);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByText('저장됨')).toBeTruthy();
      // 닫기 버튼이 DOM 에서 사라지면 blur 이벤트 없이 포커스가 body 로 간다.
      fireEvent.click(close);
      expect(screen.queryByText('실패')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.queryByText('저장됨')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it('최대 개수를 넘어 밀려난 알림의 타이머도 정리한다', () => {
    vi.useFakeTimers();
    try {
      wrap();
      for (let i = 0; i < 7; i++) fireEvent.click(screen.getByText('ok'));
      expect(screen.getAllByTestId('toast')).toHaveLength(5);
      expect(vi.getTimerCount()).toBe(5);
    } finally {
      vi.useRealTimers();
    }
  });
  it('Provider 밖에서 쓰면 오류', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Trigger />)).toThrow(/ToastProvider/);
    spy.mockRestore();
  });
});
