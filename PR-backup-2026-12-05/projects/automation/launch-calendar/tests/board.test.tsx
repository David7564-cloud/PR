// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { Board } from '../src/Board';
import { DueSoon } from '../src/DueSoon';
import { makeCard } from './helpers';

const cards = [
  makeCard({ id: 'card-001', title: 'Alpha Card', stage: 'contract' }),
  makeCard({ id: 'card-002', title: 'Beta Card', stage: 'live', date: '2026-07-01' }),
];

function renderBoard() {
  const cb = { onEdit: vi.fn(), onDelete: vi.fn(), onHistory: vi.fn(), onMove: vi.fn() };
  const { container } = render(
    <I18nProvider>
      <Board cards={cards} {...cb} />
    </I18nProvider>,
  );
  return { ...cb, container };
}

describe('Board', () => {
  it('단계마다 열을 만들고 열 제목에 카드 수를 보인다', () => {
    const { container } = renderBoard();
    expect(container.querySelectorAll('section[data-stage]')).toHaveLength(6);
    // 화면 읽기 프로그램이 '계약 · 1장' 으로 읽도록 구분자를 둔다.
    expect(container.querySelector('#lc-col-contract')?.textContent).toBe('계약 · 1장');
    expect(container.querySelector('section[data-stage=contract]')?.textContent).toContain('Alpha Card');
    expect(screen.getByRole('region', { name: '단계별 카드 보드 (가로로 스크롤)' }).tabIndex).toBe(0);
  });
  it('카드에는 id 대신 제목을 보인다', () => {
    const { container } = renderBoard();
    expect(container.querySelector('[data-card-id=card-001]')?.textContent).not.toContain('card-001');
  });
  it('키보드 대안: 단계 선택만으로는 옮기지 않고, 이동 버튼 또는 Enter 로 반영한다', () => {
    const { onMove } = renderBoard();
    const select = screen.getByLabelText('단계 변경: Alpha Card');
    const move = screen.getByRole('button', { name: '이동: Alpha Card' });
    expect(move.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(move);
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.change(select, { target: { value: 'preregister' } });
    expect(onMove).not.toHaveBeenCalled();
    expect(move.getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(move);
    expect(onMove).toHaveBeenCalledWith(cards[0], 'preregister');
    fireEvent.change(screen.getByLabelText('단계 변경: Beta Card'), { target: { value: 'ended' } });
    fireEvent.keyDown(screen.getByLabelText('단계 변경: Beta Card'), { key: 'Enter' });
    expect(onMove).toHaveBeenLastCalledWith(cards[1], 'ended');
  });
  it('드래그 앤 드롭으로 이동하고, 같은 단계에 놓으면 무시한다', () => {
    const { onMove, container } = renderBoard();
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (k: string, v: string) => data.set(k, v),
      getData: (k: string) => data.get(k) ?? '',
      effectAllowed: 'all',
    };
    const launched = container.querySelector('section[data-stage=launched]')!;
    fireEvent.dragStart(container.querySelector('[data-card-id=card-001]')!, { dataTransfer });
    fireEvent.dragOver(launched, { dataTransfer });
    expect(launched.className).toContain('is-over');
    fireEvent.drop(launched, { dataTransfer });
    expect(onMove).toHaveBeenCalledWith(cards[0], 'launched');
    fireEvent.drop(container.querySelector('section[data-stage=contract]')!, { dataTransfer });
    expect(onMove).toHaveBeenCalledTimes(1);
  });
  it('수정·이력·삭제 버튼의 이름에 카드 제목이 들어간다', () => {
    const cb = renderBoard();
    fireEvent.click(screen.getByRole('button', { name: '수정: Alpha Card' }));
    fireEvent.click(screen.getByRole('button', { name: '이력: Beta Card' }));
    fireEvent.click(screen.getByRole('button', { name: '삭제: Alpha Card' }));
    expect(cb.onEdit).toHaveBeenCalledWith(cards[0]);
    expect(cb.onHistory).toHaveBeenCalledWith(cards[1]);
    expect(cb.onDelete).toHaveBeenCalledWith(cards[0]);
  });
});

describe('DueSoon', () => {
  it('지연 → D-day → D-n 순서', () => {
    render(
      <I18nProvider>
        <DueSoon
          today="2026-06-30"
          cards={[
            makeCard({ id: 'card-001', title: 'Late', stage: 'discovery', date: '2026-06-28' }),
            makeCard({ id: 'card-002', title: 'Soon', stage: 'contract', date: '2026-07-03' }),
            makeCard({ id: 'card-003', title: 'Now', stage: 'preregister', date: '2026-06-30' }),
          ]}
        />
      </I18nProvider>,
    );
    const items = screen.getAllByTestId('lc-due-item').map((li) => li.textContent ?? '');
    expect(items[0]).toContain('Late');
    expect(items[0]).toContain('2일 지연');
    expect(items[1]).toContain('D-day');
    expect(items[2]).toContain('D-3');
  });
  it('챙길 카드가 없으면 안내 문구', () => {
    render(
      <I18nProvider>
        <DueSoon today="2026-06-30" cards={[]} />
      </I18nProvider>,
    );
    expect(screen.getByText('14일 안에 챙길 카드가 없습니다.')).toBeTruthy();
  });
});
