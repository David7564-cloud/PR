// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { InlineCell, type InlineCellProps } from '../src/InlineCell';

function setup(over: Partial<InlineCellProps> = {}) {
  const onSave = over.onSave ?? vi.fn(async () => true);
  render(
    <I18nProvider>
      <InlineCell field="담당" title="Project Tide 01" display="Demo Manager A" value="Demo Manager A" editor="text" {...over} onSave={onSave} />
    </I18nProvider>,
  );
  return { onSave };
}

// 동작 변경(#64): 접근 이름에 지금 값 (이 파일의 칸 버튼 이름)
describe('InlineCell', () => {
  it('누르면 입력칸, Enter 로 저장(앞뒤 공백 제거)하고 칸 버튼으로 포커스가 돌아온다', async () => {
    const { onSave } = setup();
    fireEvent.click(screen.getByRole('button', { name: '담당 고치기: Project Tide 01, 지금 Demo Manager A' }));
    const input = screen.getByRole('textbox', { name: '담당 고치기: Project Tide 01' });
    fireEvent.change(input, { target: { value: '  Demo Manager B ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSave).toHaveBeenCalledWith('Demo Manager B');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '담당 고치기: Project Tide 01, 지금 Demo Manager A' })));
  });
  it('Esc 는 저장하지 않고, 값이 같으면 저장을 부르지 않는다', () => {
    const { onSave } = setup();
    fireEvent.click(screen.getByRole('button', { name: '담당 고치기: Project Tide 01, 지금 Demo Manager A' }));
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(screen.getByRole('button', { name: '담당 고치기: Project Tide 01, 지금 Demo Manager A' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '담당 고치기: Project Tide 01, 지금 Demo Manager A' }));
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(onSave).not.toHaveBeenCalled();
  });
  it('저장이 실패하면 입력칸을 남긴다', async () => {
    const onSave = vi.fn(async () => false);
    setup({ onSave });
    fireEvent.click(screen.getByRole('button', { name: '담당 고치기: Project Tide 01, 지금 Demo Manager A' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'X' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.getByRole('textbox')).toBeTruthy();
  });
  it('선택형은 고르면 바로 저장한다', () => {
    const { onSave } = setup({ editor: 'select', value: '', options: [{ value: 'Game', label: '게임' }] });
    fireEvent.click(screen.getByRole('button', { name: '담당 고치기: Project Tide 01, 지금 비어 있음' }));
    fireEvent.change(screen.getByRole('combobox', { name: '담당 고치기: Project Tide 01' }), { target: { value: 'Game' } });
    expect(onSave).toHaveBeenCalledWith('Game');
  });
});

describe('InlineCell 접근 이름', () => {
  it('칸 버튼 이름에 지금 값(선택형은 선택지 이름, 빈 값은 비어 있음)을 넣고, 입력칸 이름에는 넣지 않는다', () => {
    const view = render(
      <I18nProvider>
        <InlineCell field="장르" title="T" display="게임" value="Game" editor="select" options={[{ value: 'Game', label: '게임' }]} onSave={vi.fn(async () => true)} />
        <InlineCell field="메모" title="T" display="-" value="" editor="text" onSave={vi.fn(async () => true)} />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: '메모 고치기: T, 지금 비어 있음' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '장르 고치기: T, 지금 게임' }));
    expect(screen.getByRole('combobox', { name: '장르 고치기: T' })).toBeTruthy();
    view.unmount();
  });
});

describe('InlineCell 포커스·저장 규칙', () => {
  const NAME = '담당 고치기: Project Tide 01';
  // 동작 변경(#64): 접근 이름에 지금 값. 칸 버튼 이름은 값에 따라 끝이 달라 앞부분으로 찾는다(입력칸 이름은 그대로 NAME).
  const BUTTON = /^담당 고치기: Project Tide 01, 지금 /;
  function renderWithOther(over: Partial<InlineCellProps> = {}, onOuterKey = vi.fn()) {
    const onSave = over.onSave ?? vi.fn(async () => true);
    render(
      <I18nProvider>
        <div onKeyDown={onOuterKey}>
          <InlineCell field="담당" title="Project Tide 01" display="Demo Manager A" value="Demo Manager A" editor="text" {...over} onSave={onSave} />
        </div>
        <input data-testid="other" />
      </I18nProvider>,
    );
    return { onSave, other: screen.getByTestId('other'), onOuterKey };
  }
  function deferred() {
    let resolve!: (v: boolean) => void;
    const promise = new Promise<boolean>((r) => (resolve = r));
    return { promise, resolve };
  }

  it('값을 바꾸지 않고 다른 칸으로 옮기면 포커스는 그 칸에 남는다', async () => {
    const { onSave, other } = renderWithOther();
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    act(() => other.focus());
    await act(async () => {});
    expect(screen.getByRole('button', { name: BUTTON })).toBeTruthy();
    expect(document.activeElement).toBe(other);
    expect(onSave).not.toHaveBeenCalled();
  });
  it('바꾼 값은 포커스 이탈로 저장하고, 저장이 늦게 끝나도 포커스를 가져오지 않는다', async () => {
    const d = deferred();
    const onSave = vi.fn(() => d.promise);
    const { other } = renderWithOther({ onSave });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    fireEvent.change(screen.getByRole('textbox', { name: NAME }), { target: { value: 'Demo Manager B' } });
    act(() => other.focus());
    expect(onSave).toHaveBeenCalledWith('Demo Manager B');
    await act(async () => d.resolve(true));
    expect(screen.getByRole('button', { name: BUTTON })).toBeTruthy();
    expect(document.activeElement).toBe(other);
  });
  it('Esc 는 칸 버튼으로 포커스를 돌리고 바깥으로 전파하지 않는다', async () => {
    const outer = vi.fn();
    const { onSave } = renderWithOther({}, outer);
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: NAME }), { key: 'Escape' });
    expect(outer).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: BUTTON })));
    expect(onSave).not.toHaveBeenCalled();
  });
  it('저장 중에는 입력칸이 잠기고, Enter 뒤 포커스 이탈로 두 번 저장하지 않는다', async () => {
    const d = deferred();
    const onSave = vi.fn(() => d.promise);
    const { other } = renderWithOther({ onSave });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    const input = screen.getByRole('textbox', { name: NAME }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Demo Manager B' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // 동작 변경(#70): busy 규칙. disabled 대신 aria-disabled 와 코드 막기로 잠근다(포커스가 입력칸에 남는다).
    expect(input.getAttribute('aria-disabled')).toBe('true');
    fireEvent.blur(input);
    act(() => other.focus());
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve(true));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
  it('글·숫자·날짜 칸: 저장 중에는 aria-disabled 로 잠그고 포커스는 입력칸에 남으며, 두 번째 Enter·입력은 받지 않는다', async () => {
    for (const editor of ['text', 'number', 'date'] as const) {
      const d = deferred();
      const onSave = vi.fn(() => d.promise);
      const value = editor === 'number' ? '1' : editor === 'date' ? '2026-07-01' : 'A';
      const next = editor === 'number' ? '2' : editor === 'date' ? '2026-07-02' : 'B';
      const { unmount } = render(
        <I18nProvider>
          <InlineCell field="칸" title="T" display={value} value={value} editor={editor} onSave={onSave} />
        </I18nProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: /^칸 고치기: T, 지금 / }));
      const input = screen.getByLabelText('칸 고치기: T') as HTMLInputElement;
      fireEvent.change(input, { target: { value: next } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(input.disabled, editor).toBe(false);
      expect(input.getAttribute('aria-disabled'), editor).toBe('true');
      expect(document.activeElement, editor).toBe(input);
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.blur(input);
      expect(onSave, editor).toHaveBeenCalledTimes(1);
      expect(onSave, editor).toHaveBeenCalledWith(next);
      await act(async () => d.resolve(true));
      expect(onSave, editor).toHaveBeenCalledTimes(1);
      unmount();
    }
  });
  it('저장이 실패하면 입력칸에 포커스를 다시 둔다', async () => {
    const d = deferred();
    const onSave = vi.fn(() => d.promise);
    const { other } = renderWithOther({ onSave });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    const input = screen.getByRole('textbox', { name: NAME }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'X' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // 저장 중 잠긴 입력칸에서 포커스가 빠진 상태(jsdom 은 잠긴 칸의 blur() 를 무시하므로 다른 칸으로 옮긴다).
    act(() => other.focus());
    expect(document.activeElement).toBe(other);
    await act(async () => d.resolve(false));
    expect(onSave).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: NAME })));
  });
  it('숫자 칸: 읽을 수 없는 값은 Enter·포커스 이탈 모두 저장하지 않고 입력칸을 남긴다', async () => {
    const { onSave, other } = renderWithOther({ editor: 'number', value: '1200', display: '1200' });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    const input = screen.getByRole('spinbutton', { name: NAME }) as HTMLInputElement;
    // jsdom 은 badInput 을 만들지 않으므로 브라우저가 알려 주는 상태를 흉내 낸다.
    Object.defineProperty(input, 'validity', { configurable: true, value: { badInput: true, valid: false } });
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    act(() => other.focus());
    await act(async () => {});
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('spinbutton', { name: NAME })).toBeTruthy();
  });
  it('선택형: 닫힌 목록에서 화살표 키로 바뀐 값은 초안으로만 두고 Enter 로 저장한다', async () => {
    const options = [{ value: 'Game', label: '게임' }, { value: 'App', label: '앱' }];
    const { onSave } = renderWithOther({ editor: 'select', value: '', options });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    const select = screen.getByRole('combobox', { name: NAME });
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.change(select, { target: { value: 'Game' } });
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.change(select, { target: { value: 'App' } });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('App');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: BUTTON })));
  });
  it('선택형: 화살표 키로 바꾼 초안은 포커스 이탈로 저장하고 포커스는 옮긴 칸에 남는다', async () => {
    const options = [{ value: 'Game', label: '게임' }];
    const { onSave, other } = renderWithOther({ editor: 'select', value: '', options });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    const select = screen.getByRole('combobox', { name: NAME });
    fireEvent.keyDown(select, { key: 'End' });
    fireEvent.change(select, { target: { value: 'Game' } });
    expect(onSave).not.toHaveBeenCalled();
    act(() => other.focus());
    expect(onSave).toHaveBeenCalledWith('Game');
    await act(async () => {});
    expect(document.activeElement).toBe(other);
  });
  it('선택형: 키 입력 없이 고르면(목록에서 고르기) 바로 저장하고, 저장 중 포커스 이탈로 닫지 않는다', async () => {
    const d = deferred();
    const onSave = vi.fn(() => d.promise);
    const options = [{ value: 'Game', label: '게임' }, { value: 'App', label: '앱' }];
    renderWithOther({ editor: 'select', value: '', options, onSave });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    const select = screen.getByRole('combobox', { name: NAME });
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.change(select, { target: { value: 'Game' } });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: 'App' } });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('App');
    fireEvent.blur(select);
    expect(screen.getByRole('combobox', { name: NAME })).toBeTruthy();
    await act(async () => d.resolve(true));
    expect(screen.getByRole('button', { name: BUTTON })).toBeTruthy();
  });
  it('선택형: 저장 중에는 disabled 대신 aria-disabled 로 잠그고 포커스는 목록에 남으며, 그사이 다시 골라도 한 번만 저장한다', async () => {
    const d = deferred();
    const onSave = vi.fn(() => d.promise);
    const options = [{ value: 'Game', label: '게임' }, { value: 'App', label: '앱' }];
    renderWithOther({ editor: 'select', value: '', options, onSave });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    const select = screen.getByRole('combobox', { name: NAME }) as HTMLSelectElement;
    expect(document.activeElement).toBe(select);
    fireEvent.change(select, { target: { value: 'App' } });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(select.disabled).toBe(false);
    expect(select.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(select);
    fireEvent.change(select, { target: { value: 'Game' } });
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(select.value).toBe('App');
    await act(async () => d.resolve(true));
    expect(onSave).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: BUTTON })));
  });
});
