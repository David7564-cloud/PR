// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { ColumnMenu } from '../src/ColumnMenu';

function setup(withFilter = true) {
  const onSort = vi.fn();
  const onFilter = vi.fn();
  render(
    <I18nProvider>
      <ColumnMenu
        label="담당"
        sortDir={null}
        onSort={onSort}
        filter={withFilter ? { options: [{ value: 'Demo Manager A', label: 'Demo Manager A' }], value: [], onChange: onFilter } : undefined}
      />
    </I18nProvider>,
  );
  return { onSort, onFilter, button: screen.getByRole('button', { name: '담당 열 메뉴' }) };
}

describe('ColumnMenu', () => {
  it('열면 정렬 버튼에 포커스, 정렬을 누르면 알리고 닫는다', () => {
    const { onSort, button } = setup();
    fireEvent.click(button);
    expect(screen.getByRole('group', { name: '담당 열 메뉴' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '오름차순 정렬' }));
    fireEvent.click(screen.getByRole('button', { name: '내림차순 정렬' }));
    expect(onSort).toHaveBeenCalledWith('desc');
    expect(screen.queryByRole('group', { name: '담당 열 메뉴' })).toBeNull();
    expect(document.activeElement).toBe(button);
  });
  it('값 체크 필터는 공용 다중 선택으로 고른다', () => {
    const { onFilter, button } = setup();
    fireEvent.click(button);
    const input = screen.getByRole('combobox', { name: '담당 값 거르기' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onFilter).toHaveBeenCalledWith(['Demo Manager A']);
  });
  it('Esc 로 닫고, 필터가 없는 열은 정렬만 보인다', () => {
    const { button } = setup(false);
    fireEvent.click(button);
    expect(screen.queryByRole('combobox')).toBeNull();
    fireEvent.keyDown(screen.getByRole('group', { name: '담당 열 메뉴' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: '담당 열 메뉴' })).toBeNull();
  });
});

describe('ColumnMenu 접근성·닫기', () => {
  function renderWithOutside() {
    render(
      <I18nProvider>
        <ColumnMenu label="담당" sortDir="asc" onSort={vi.fn()} />
        <button type="button">outside</button>
      </I18nProvider>,
    );
    return { button: screen.getByRole('button', { name: '담당 열 메뉴' }), outside: screen.getByRole('button', { name: 'outside' }) };
  }
  it('aria-haspopup 없이 aria-expanded·aria-controls 로 묶음을 가리키고, 지금 정렬은 눌린 상태다', () => {
    const { button } = renderWithOutside();
    expect(button.hasAttribute('aria-haspopup')).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    const group = screen.getByRole('group', { name: '담당 열 메뉴' });
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(group.id).not.toBe('');
    expect(button.getAttribute('aria-controls')).toBe(group.id);
    expect(screen.getByRole('button', { name: '오름차순 정렬' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '내림차순 정렬' }).getAttribute('aria-pressed')).toBe('false');
  });
  it('포커스가 메뉴 안에서 움직이면 열려 있고, 메뉴와 버튼 밖으로 나가면 닫는다', () => {
    const { button, outside } = renderWithOutside();
    fireEvent.click(button);
    act(() => screen.getByRole('button', { name: '내림차순 정렬' }).focus());
    act(() => button.focus());
    expect(screen.getByRole('group', { name: '담당 열 메뉴' })).toBeTruthy();
    act(() => screen.getByRole('button', { name: '오름차순 정렬' }).focus());
    act(() => outside.focus());
    expect(screen.queryByRole('group', { name: '담당 열 메뉴' })).toBeNull();
    expect(document.activeElement).toBe(outside);
  });
  it('바깥을 누르면 닫는다', () => {
    const { button, outside } = renderWithOutside();
    fireEvent.click(button);
    fireEvent.mouseDown(outside);
    expect(screen.queryByRole('group', { name: '담당 열 메뉴' })).toBeNull();
  });
});

describe('ColumnMenu 안의 다중 선택', () => {
  it('열린 값 목록을 닫는 Esc 는 메뉴를 닫지 않고, 다음 Esc 가 메뉴를 닫는다', () => {
    const { button } = setup();
    fireEvent.click(button);
    const input = screen.getByRole('combobox', { name: '담당 값 거르기' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.getByRole('group', { name: '담당 열 메뉴' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('combobox', { name: '담당 값 거르기' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: '담당 열 메뉴' })).toBeNull();
  });
});
