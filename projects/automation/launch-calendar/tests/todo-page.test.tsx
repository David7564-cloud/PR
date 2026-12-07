// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { Card } from '../domain';
import { LANES } from '../rules';
import { TodoPage } from '../src/TodoPage';
import { makeCard } from './helpers';

// 오늘 2026-06-30. makeCard 기본값: 공개 예정일 2026-07-05(D-5), 협업 검토, 상태 시작일 2026-06-25, 담당 Demo Manager A.
const CARDS: Card[] = [
  makeCard({ id: 'card-001' }),
  makeCard({ id: 'card-002', date: '2026-06-20', collab: 'active', owner: 'Demo Manager B' }),
  makeCard({ id: 'card-003', collab: 'undecided', date: '', owner: '' }),
  makeCard({ id: 'card-004', productId: '', earlyDate: '2026-07-01', statusSince: '2026-06-01' }),
  makeCard({ id: 'card-005', collab: 'done' }),
];

function renderPage(cards: Card[], onOpen = vi.fn()) {
  render(
    <I18nProvider>
      <TodoPage cards={cards} today="2026-06-30" onOpen={onOpen} />
    </I18nProvider>,
  );
  return onOpen;
}
const lane = (l: string) => document.querySelector<HTMLElement>(`[data-lane="${l}"]`)!;
const ids = (el: HTMLElement) => within(el).queryAllByTestId('lc-todo-item').map((x) => x.getAttribute('data-card-id'));

describe('TodoPage', () => {
  it('레인 7개를 정한 순서로 보이고 카드를 규칙대로 넣는다', () => {
    renderPage(CARDS);
    expect([...document.querySelectorAll('[data-lane]')].map((e) => e.getAttribute('data-lane'))).toEqual([...LANES]);
    expect(ids(lane('support-needed'))).toEqual(['card-004']);
    expect(ids(lane('overdue'))).toEqual(['card-002']);
    expect(ids(lane('imminent'))).toEqual(['card-001', 'card-004']);
    expect(ids(lane('undecided'))).toEqual(['card-003']);
    expect(ids(lane('pending-entry'))).toEqual(['card-004']);
    expect(ids(lane('stale'))).toEqual(['card-004']);
    expect(ids(lane('undated'))).toEqual(['card-003']);
    expect(within(lane('imminent')).getByText('2건')).toBeTruthy();
  });
  it('담당자별 건수 표: 담당 없음은 맨 뒤, 완료 카드는 세지 않는다', () => {
    renderPage(CARDS);
    const table = screen.getByRole('table', { name: '담당자별 할 일 건수' });
    const rows = within(table).getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent));
    expect(rows).toEqual([
      ['Demo Manager A', '1', '0', '2', '0', '1', '1', '0', '2'],
      ['Demo Manager B', '0', '1', '0', '0', '0', '0', '0', '1'],
      ['담당 없음', '0', '0', '0', '1', '0', '0', '1', '1'],
    ]);
  });
  it('카드 이름을 누르면 카드를 연다', () => {
    const onOpen = renderPage(CARDS);
    fireEvent.click(within(lane('overdue')).getByRole('button', { name: 'Project Tide 01' }));
    expect(onOpen).toHaveBeenCalledWith(CARDS[1]);
  });
  it('할 일이 하나도 없으면 레인마다 할 일 없음', () => {
    renderPage([CARDS[4]]);
    expect(screen.getAllByText('할 일 없음')).toHaveLength(LANES.length);
    expect(screen.getByText('할 일이 있는 담당자가 없습니다')).toBeTruthy();
  });
});
