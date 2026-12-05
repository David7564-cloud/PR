// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { MonthCalendar } from '../src/MonthCalendar';
import { makeCard } from './helpers';

describe('MonthCalendar', () => {
  it('오늘이 속한 달에서 시작하고, 이전·다음 달로 이동한다', () => {
    const onOpen = vi.fn();
    const cards = [makeCard({ id: 'card-001', title: 'June Card', date: '2026-06-10' }), makeCard({ id: 'card-002', title: 'July Card', date: '2026-07-03' })];
    render(
      <I18nProvider>
        <MonthCalendar cards={cards} today="2026-06-30" onOpen={onOpen} />
      </I18nProvider>,
    );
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
});
