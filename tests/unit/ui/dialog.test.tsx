// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Dialog } from '@shared/components/Dialog';

function Host() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button onClick={() => setOpen(true)}>열기</button>
      {open && (
        <Dialog title="제목" onClose={() => setOpen(false)} testId="dlg">
          <input aria-label="첫 입력" />
          <button>확인</button>
        </Dialog>
      )}
    </>
  );
}

describe('Dialog', () => {
  it('이름 있는 모달, 첫 입력 포커스, Tab 순환, Escape 닫기', () => {
    render(<Host />);
    const dialog = screen.getByRole('dialog', { name: '제목' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByTestId('dlg')).toBe(dialog);
    expect(document.activeElement).toBe(screen.getByLabelText('첫 입력'));
    screen.getByText('확인').focus();
    fireEvent.keyDown(screen.getByText('확인'), { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByLabelText('첫 입력'));
    fireEvent.keyDown(screen.getByLabelText('첫 입력'), { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByText('확인'));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('포커스가 밖에 있어도 Escape 로 닫고, 닫히면 본문 스크롤 잠금을 푼다', () => {
    document.body.style.overflow = 'auto';
    render(<Host />);
    expect(document.body.style.overflow).toBe('hidden');
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('auto');
    document.body.style.overflow = '';
  });
  it('포커스할 요소가 없으면 대화상자 자체에 포커스', () => {
    render(
      <Dialog title="안내" onClose={() => {}}>
        <p>본문</p>
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: '안내' });
    expect(dialog.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(dialog);
  });
  it('숨김·비활성 요소는 포커스 순환에서 뺀다', () => {
    render(
      <Dialog title="필터" onClose={() => {}}>
        <button hidden>숨김</button>
        <div hidden>
          <button>숨김 안</button>
        </div>
        <button disabled>비활성</button>
        <fieldset disabled>
          <input aria-label="비활성 묶음" />
        </fieldset>
        <button style={{ display: 'none' }}>안 보임</button>
        <button>처음</button>
        <button>끝</button>
      </Dialog>,
    );
    expect(document.activeElement).toBe(screen.getByText('처음'));
    screen.getByText('끝').focus();
    fireEvent.keyDown(screen.getByText('끝'), { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByText('처음'));
  });
  it('tabindex 가 음수인 요소는 처음 포커스와 Tab 순환에서 뺀다', () => {
    render(
      <Dialog title="탭" onClose={() => {}}>
        <button tabIndex={-1}>고르지 않은 탭</button>
        <button>고른 탭</button>
        <span tabIndex={-1}>음수 칸</span>
        <button>끝</button>
      </Dialog>,
    );
    const chosen = screen.getByText('고른 탭');
    expect(document.activeElement).toBe(chosen);
    const prevented = !fireEvent.keyDown(chosen, { key: 'Tab', shiftKey: true });
    expect(prevented).toBe(true);
    expect(document.activeElement).toBe(screen.getByText('끝'));
    fireEvent.keyDown(screen.getByText('끝'), { key: 'Tab' });
    expect(document.activeElement).toBe(chosen);
  });
  it('겹친 대화상자는 Escape 한 번에 맨 위만 닫힌다', () => {
    function Nested() {
      const [outer, setOuter] = useState(true);
      const [inner, setInner] = useState(true);
      return (
        <>
          {outer && (
            <Dialog title="바깥" onClose={() => setOuter(false)}>
              <button>바깥 버튼</button>
              {inner && (
                <Dialog title="안쪽" onClose={() => setInner(false)}>
                  <button>안쪽 버튼</button>
                </Dialog>
              )}
            </Dialog>
          )}
        </>
      );
    }
    document.body.style.overflow = 'scroll';
    render(<Nested />);
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.queryByRole('dialog', { name: '안쪽' })).toBeNull();
    expect(screen.getByRole('dialog', { name: '바깥' })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('scroll');
    document.body.style.overflow = '';
  });
});
