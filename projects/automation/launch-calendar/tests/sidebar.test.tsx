// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { Chip } from '../rules';
import { Sidebar, type SidebarProps } from '../src/Sidebar';

const COUNTS: Record<Chip, number> = { all: 40, undecided: 6, imminent: 3, overdue: 4, undated: 5, active: 9 };

function setup(over: Partial<SidebarProps> = {}): SidebarProps {
  const props: SidebarProps = {
    page: 'calendar', onPage: vi.fn(), kind: 'all', onKind: vi.fn(), chip: 'all', onChip: vi.fn(), counts: COUNTS, collapsed: false, onToggle: vi.fn(), ...over,
  };
  render(
    <I18nProvider>
      <Sidebar {...props} />
    </I18nProvider>,
  );
  return props;
}

describe('Sidebar', () => {
  it('페이지 링크 5개, 지금 페이지는 aria-current', () => {
    const p = setup();
    const nav = screen.getByRole('navigation', { name: '출시 캘린더 메뉴' });
    const pages = within(within(nav).getByRole('group', { name: '페이지' })).getAllByRole('button');
    expect(pages.map((b) => b.textContent)).toEqual(['캘린더', '할 일', '동기화 현황', '변경 이력', '필드 관리']);
    expect(pages[0].getAttribute('aria-current')).toBe('page');
    expect(pages[1].getAttribute('aria-current')).toBeNull();
    fireEvent.click(pages[1]);
    expect(p.onPage).toHaveBeenCalledWith('todo');
  });
  it('종류와 칩은 aria-pressed, 칩 이름에 건수가 들어간다', () => {
    const p = setup({ kind: 'update', chip: 'undecided' });
    expect(screen.getByRole('button', { name: '업데이트' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '전체 종류' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: '신규 출시' }));
    expect(p.onKind).toHaveBeenCalledWith('release');
    const chips = within(screen.getByRole('group', { name: '빠른 조건' })).getAllByRole('button');
    expect(chips.map((c) => c.getAttribute('aria-label'))).toEqual(['전체 40건', '미판단 6건', '임박 3건', '지남 4건', '날짜 미정 5건', '협업 진행 9건']);
    expect(screen.getByRole('button', { name: '미판단 6건' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '지남 4건' }));
    expect(p.onChip).toHaveBeenCalledWith('overdue');
  });
  it('캘린더가 아닌 페이지에서는 칩을 숨긴다', () => {
    setup({ page: 'sync' });
    expect(screen.queryByRole('group', { name: '빠른 조건' })).toBeNull();
    expect(screen.getByRole('group', { name: '종류' })).toBeTruthy();
  });
  it('접기 버튼: aria-expanded 와 본문 hidden', () => {
    const p = setup();
    const toggle = screen.getByRole('button', { name: '메뉴 접기' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(p.onToggle).toHaveBeenCalled();
  });
  it('서랍 바깥의 어두운 막을 누르면 접는다', () => {
    const p = setup();
    const backdrop = document.querySelector<HTMLElement>('.lc-sidebar-backdrop');
    expect(backdrop).not.toBeNull();
    expect(backdrop!.getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(backdrop!);
    expect(p.onToggle).toHaveBeenCalledTimes(1);
  });
  it('접힌 상태에는 어두운 막이 없다', () => {
    setup({ collapsed: true });
    expect(document.querySelector('.lc-sidebar-backdrop')).toBeNull();
  });
  it('접힌 상태는 펼치기 버튼만 보인다', () => {
    setup({ collapsed: true });
    const toggle = screen.getByRole('button', { name: '메뉴 펼치기' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')?.hidden).toBe(true);
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});

describe('Sidebar 서랍(좁은 화면) 키보드', () => {
  it('Esc 는 서랍을 닫고 포커스를 접기 버튼으로 돌린다', () => {
    const p = setup({ drawer: true });
    const link = screen.getByRole('button', { name: '할 일' });
    link.focus();
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(p.onToggle).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '메뉴 접기' }));
  });
  it('Tab 은 서랍 안에서 돈다: 마지막에서 Tab 은 처음으로, 처음에서 Shift+Tab 은 마지막으로', () => {
    setup({ drawer: true });
    const toggle = screen.getByRole('button', { name: '메뉴 접기' });
    const last = screen.getByRole('button', { name: '협업 진행 9건' });
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(toggle);
    fireEvent.keyDown(toggle, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
  it('넓은 화면(서랍 아님)에서는 Esc·Tab 을 건드리지 않는다', () => {
    const p = setup({ drawer: false });
    const last = screen.getByRole('button', { name: '협업 진행 9건' });
    last.focus();
    fireEvent.keyDown(last, { key: 'Escape' });
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(p.onToggle).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(last);
  });
});

