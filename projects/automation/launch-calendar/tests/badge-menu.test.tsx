// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { BadgeMenu, type BadgeMenuProps } from '../src/BadgeMenu';

const OPTIONS = [
  { value: 'undecided', label: '미판단' },
  { value: 'review', label: '검토' },
  { value: 'active', label: '진행' },
];

function setup(over: Partial<BadgeMenuProps> = {}) {
  const onChange = vi.fn();
  render(
    <I18nProvider>
      <BadgeMenu field="협업 상태" title="Project Tide 01" display="검토" options={OPTIONS} value={['review']} onChange={onChange} {...over} />
    </I18nProvider>,
  );
  // 동작 변경(#64): 접근 이름에 지금 값. 덮어쓴 value 에 따라 끝이 달라 앞부분으로 찾는다.
  return { onChange, button: screen.getByRole('button', { name: /^협업 상태 바꾸기: Project Tide 01, 지금 / }) };
}

describe('BadgeMenu', () => {
  it('하나만 고르는 값: 지금 값이 체크되어 열리고, 다른 값을 고르면 바꾸고 닫는다', () => {
    const { onChange, button } = setup();
    expect(button.getAttribute('aria-label')).toBe('협업 상태 바꾸기: Project Tide 01, 지금 검토');
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    fireEvent.click(button);
    const menu = screen.getByRole('menu', { name: '협업 상태 바꾸기: Project Tide 01' });
    expect(screen.getByRole('menuitemradio', { name: '검토' }).getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '검토' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '진행' }));
    expect(onChange).toHaveBeenCalledWith(['active']);
    expect(menu.isConnected).toBe(false);
    expect(document.activeElement).toBe(button);
  });
  it('여러 개 고르는 값: 열린 채로 켜고 끄며 결과는 선택지 순서', () => {
    const { onChange, button } = setup({ multiple: true, value: ['active'] });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '미판단' }));
    expect(onChange).toHaveBeenLastCalledWith(['undecided', 'active']);
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '진행' }));
    // 부모가 값을 바꾸지 않아도 열린 메뉴의 초안에 앞 선택(미판단)이 남는다(2026-12-07 리뷰 수정).
    expect(onChange).toHaveBeenLastCalledWith(['undecided']);
    expect(screen.getByRole('menu')).toBeTruthy();
  });
  it('키보드: 아래 화살표로 열고 옮기며 Esc 로 닫는다', () => {
    const { button } = setup({ value: [] });
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '미판단' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '검토' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'End' });
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '진행' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});

describe('BadgeMenu 키보드·닫기·여러 개 초안', () => {
  it('여러 개 고르기: 부모가 값을 아직 바꾸지 않아도 빠르게 누른 선택이 쌓인다', () => {
    const { onChange, button } = setup({ multiple: true, value: [] });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '미판단' }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '검토' }));
    expect(onChange).toHaveBeenLastCalledWith(['undecided', 'review']);
    expect(screen.getByRole('menuitemcheckbox', { name: '검토' }).getAttribute('aria-checked')).toBe('true');
  });
  it('위 화살표로 열면 마지막 항목, 처음에서 위로 가면 마지막, 마지막에서 아래로 가면 처음', () => {
    const { button } = setup({ value: [] });
    fireEvent.keyDown(button, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '진행' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '미판단' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '진행' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '검토' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Home' });
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '미판단' }));
  });
  it('포커스 받는 항목은 하나뿐이다(roving tabindex)', () => {
    const { button } = setup();
    fireEvent.click(button);
    const tabs = screen.getAllByRole('menuitemradio').map((el) => el.getAttribute('tabindex'));
    expect(tabs).toEqual(['-1', '0', '-1']);
  });
  it('Tab·바깥 누르기로 닫고, Esc 는 바깥으로 전파하지 않는다', () => {
    const outer = vi.fn();
    const onChange = vi.fn();
    render(
      <I18nProvider>
        <div onKeyDown={outer}>
          <BadgeMenu field="협업 상태" title="Project Tide 01" display="검토" options={OPTIONS} value={['review']} onChange={onChange} />
        </div>
        <p data-testid="outside">outside</p>
      </I18nProvider>,
    );
    // 동작 변경(#64): 접근 이름에 지금 값
    const button = screen.getByRole('button', { name: '협업 상태 바꾸기: Project Tide 01, 지금 검토' });
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(button);
    fireEvent.mouseDown(screen.getByTestId('outside'));
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(button);
    outer.mockClear();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(outer).not.toHaveBeenCalled();
  });
  it('하나만 고르는 값: 지금 값을 다시 고르면 알리지 않고 닫는다', () => {
    const { onChange, button } = setup();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('menuitemradio', { name: '검토' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
  });
  it('접근 이름에 지금 값을 넣는다: 여러 값은 선택지 이름을 쉼표로, 빈 값은 비어 있음', () => {
    const view = render(
      <I18nProvider>
        <BadgeMenu field="지원 항목" title="T" display="미판단, 진행" options={OPTIONS} value={['active', 'undecided']} multiple onChange={vi.fn()} />
        <BadgeMenu field="내부 등급" title="T" display="-" options={[...OPTIONS, { value: '', label: '-' }]} value={['']} onChange={vi.fn()} />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: '지원 항목 바꾸기: T, 지금 미판단, 진행' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '내부 등급 바꾸기: T, 지금 비어 있음' })).toBeTruthy();
    // 메뉴 이름은 지금 값 없이 둔다(열린 메뉴 안에서 값이 바뀐다).
    fireEvent.click(screen.getByRole('button', { name: '내부 등급 바꾸기: T, 지금 비어 있음' }));
    expect(screen.getByRole('menu', { name: '내부 등급 바꾸기: T' })).toBeTruthy();
    view.unmount();
  });
  it('지금 값 글자를 따로 받으면 그 글자를 쓴다', () => {
    render(
      <I18nProvider>
        <BadgeMenu field="지원 항목" title="T" display="지원 없음" now="지원 없음" options={OPTIONS} value={[]} multiple onChange={vi.fn()} />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: '지원 항목 바꾸기: T, 지금 지원 없음' })).toBeTruthy();
  });
});
