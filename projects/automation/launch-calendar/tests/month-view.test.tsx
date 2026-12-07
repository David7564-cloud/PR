// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { Card } from '../domain';
import { MonthView } from '../src/MonthView';
import { makeCard } from './helpers';

function renderView(cards: Card[], onOpen = vi.fn()) {
  render(
    <I18nProvider>
      <MonthView cards={cards} today="2026-06-30" onOpen={onOpen} />
    </I18nProvider>,
  );
  return onOpen;
}

describe('MonthView', () => {
  it('오늘이 속한 달에서 시작하고, 이전·다음 달로 이동하며, 칩을 누르면 카드를 연다', () => {
    const cards = [makeCard({ id: 'card-001', title: 'June Card', date: '2026-06-10' }), makeCard({ id: 'card-002', title: 'July Card', date: '2026-07-03' })];
    const onOpen = renderView(cards);
    expect(screen.getByRole('heading', { name: '2026년 6월' })).toBeTruthy();
    expect(screen.getByRole('table', { name: '2026년 6월 공개 일정' })).toBeTruthy();
    expect(screen.getByText('이번 달 1건')).toBeTruthy();
    expect(document.querySelector('[aria-current=date]')?.textContent).toContain('30');
    fireEvent.click(screen.getByRole('button', { name: 'June Card' }));
    expect(onOpen).toHaveBeenCalledWith(cards[0]);
    fireEvent.click(screen.getByRole('button', { name: '다음 달' }));
    expect(screen.getByRole('heading', { name: '2026년 7월' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'July Card' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '이전 달' }));
    fireEvent.click(screen.getByRole('button', { name: '이전 달' }));
    expect(screen.getByRole('heading', { name: '2026년 5월' })).toBeTruthy();
  });
  it('날짜 칸 안의 칩은 내부 등급 순이고, 등급 글자는 읽기 이름에 들어가지 않는다', () => {
    renderView([
      makeCard({ id: 'card-001', title: 'Third Pick', grade: 'c', date: '2026-06-12' }),
      makeCard({ id: 'card-002', title: 'Unrated Pick', grade: '', date: '2026-06-12' }),
      makeCard({ id: 'card-003', title: 'Top Pick', grade: 's', date: '2026-06-12' }),
    ]);
    const chips = screen.getAllByTestId('lc-cal-item');
    expect(chips.map((c) => c.getAttribute('data-card-id'))).toEqual(['card-003', 'card-001', 'card-002']);
    expect(chips[0].querySelector('[aria-hidden="true"]')?.textContent).toBe('S');
    expect(screen.getByRole('button', { name: 'Top Pick' })).toBe(chips[0]);
  });
  it('포커스·마우스로 미리보기를 띄우고 Escape 로 닫는다', () => {
    renderView([makeCard({ id: 'card-001', title: 'Tip Card', partner: 'Studio Iris-02', grade: 'a', collab: 'active', date: '2026-06-30' })]);
    const chip = screen.getByRole('button', { name: 'Tip Card' });
    act(() => chip.focus());
    const tip = screen.getByRole('tooltip');
    expect(chip.getAttribute('aria-describedby')).toBe(tip.id);
    for (const text of ['파트너: Studio Iris-02', '내부 등급: A', '협업 상태: 진행', 'D-day: D-day']) expect(within(tip).getByText(text)).toBeTruthy();
    fireEvent.keyDown(chip, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(chip.getAttribute('aria-describedby')).toBeNull();
    act(() => chip.blur());
    fireEvent.mouseEnter(chip.parentElement!);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.mouseLeave(chip.parentElement!);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('MonthView 건수·Escape·세계 바뀜', () => {
  it('이번 달 건수는 날짜 수가 아니라 카드 수다', () => {
    renderView([
      makeCard({ id: 'card-001', title: 'Same Day A', date: '2026-06-12' }),
      makeCard({ id: 'card-002', title: 'Same Day B', date: '2026-06-12' }),
      makeCard({ id: 'card-003', title: 'Other Day', date: '2026-06-20' }),
    ]);
    expect(screen.getByText('이번 달 3건')).toBeTruthy();
  });
  it('칩에서 Escape 로 미리보기를 닫을 때는 바깥으로 전하지 않는다', () => {
    const outer = vi.fn();
    render(
      <I18nProvider>
        <div onKeyDown={outer}>
          <MonthView cards={[makeCard({ id: 'card-001', title: 'Tip Card', date: '2026-06-30' })]} today="2026-06-30" onOpen={vi.fn()} />
        </div>
      </I18nProvider>,
    );
    const chip = screen.getByRole('button', { name: 'Tip Card' });
    act(() => chip.focus());
    fireEvent.keyDown(chip, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(outer).not.toHaveBeenCalled();
  });
  it('마우스로 연 미리보기도 문서 어디서든 Escape 로 닫는다', () => {
    renderView([makeCard({ id: 'card-001', title: 'Hover Card', date: '2026-06-30' })]);
    const chip = screen.getByRole('button', { name: 'Hover Card' });
    fireEvent.mouseEnter(chip.parentElement!);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('세계(worldKey)나 오늘이 바뀌면 오늘이 속한 달로 돌아간다', () => {
    const ui = (worldKey: number, today: string) => (
      <I18nProvider>
        <MonthView cards={[]} today={today} worldKey={worldKey} onOpen={vi.fn()} />
      </I18nProvider>
    );
    const view = render(ui(1, '2026-06-30'));
    fireEvent.click(screen.getByRole('button', { name: '다음 달' }));
    fireEvent.click(screen.getByRole('button', { name: '다음 달' }));
    expect(screen.getByRole('heading', { name: '2026년 8월' })).toBeTruthy();
    view.rerender(ui(2, '2026-06-30'));
    expect(screen.getByRole('heading', { name: '2026년 6월' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '이전 달' }));
    view.rerender(ui(2, '2026-09-02'));
    expect(screen.getByRole('heading', { name: '2026년 9월' })).toBeTruthy();
  });
});
