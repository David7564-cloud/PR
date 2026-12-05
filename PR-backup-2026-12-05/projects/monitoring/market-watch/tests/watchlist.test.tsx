// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useMarketActions } from '../src/useMarketActions';
import { WatchlistView } from '../src/WatchlistView';
import { createTestStore, renderInShell } from './ui-helpers';

/** 앱처럼 처리 중 가드·중단 표시(useMarketActions)를 화면 밖에서 넘긴다. */
function Watch() {
  return <WatchlistView actions={useMarketActions()} />;
}

describe('WatchlistView', () => {
  it('데이터 추가로 후보를 넣으면 채널별 순위 열이 보이고, 삭제하면 빈 상태', async () => {
    renderInShell(<Watch />);
    expect(await screen.findByText('관심 콘텐츠가 없습니다')).toBeTruthy();
    fireEvent.click(screen.getByText('데이터 추가'));
    const t = await screen.findByRole('table', { name: '관심 목록 · 기준 2026-06-29' });
    expect(within(t).getAllByRole('row')).toHaveLength(2);
    expect(within(t).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      '콘텐츠',
      '우리 채널 취급',
      'Vela Hub (Demo)',
      'Lattice Stream (Demo)',
      'Quartz Shelf (Demo)',
      '관리',
    ]);
    expect(screen.getByText('1/20개')).toBeTruthy();
    fireEvent.click(within(t).getByRole('button', { name: /^관심 목록에서 삭제: / }));
    expect(await screen.findByText('관심 콘텐츠가 없습니다')).toBeTruthy();
    expect(await screen.findByText('관심 목록에서 뺐습니다.')).toBeTruthy();
  });
  it('후보가 없으면(빈 시나리오) 데이터 추가가 실패 토스트를 보인다', async () => {
    renderInShell(<Watch />, 'seed=42&scenario=empty');
    await screen.findByText('관심 콘텐츠가 없습니다');
    fireEvent.click(screen.getByText('데이터 추가'));
    expect(await screen.findByText('데이터를 추가하지 못했습니다. 다시 시도하세요.')).toBeTruthy();
  });
});

const removeButtons = () => screen.queryAllByRole('button', { name: /^관심 목록에서 삭제: / });

describe('WatchlistView 처리 중·포커스', () => {
  it('삭제 처리 중에는 aria-disabled + 클릭 무시, 삭제 뒤 포커스는 다음 항목의 삭제 버튼, 마지막이면 화면으로', async () => {
    const store = createTestStore();
    renderInShell(<Watch />, 'seed=42', store);
    await screen.findByText('관심 콘텐츠가 없습니다');
    fireEvent.click(screen.getByText('데이터 추가'));
    await waitFor(() => expect(removeButtons()).toHaveLength(1));
    fireEvent.click(screen.getByText('데이터 추가'));
    await waitFor(() => expect(removeButtons()).toHaveLength(2));
    const [first, second] = removeButtons();
    const secondLabel = second.getAttribute('aria-label');
    const release = store.hold();
    fireEvent.click(first);
    expect(first.getAttribute('aria-disabled')).toBe('true');
    expect(first.hasAttribute('disabled')).toBe(false);
    fireEvent.click(first);
    release();
    await waitFor(() => expect(removeButtons()).toHaveLength(1));
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe(secondLabel));
    expect(await screen.findAllByText('관심 목록에서 뺐습니다.')).toHaveLength(1);
    fireEvent.click(removeButtons()[0]);
    expect(await screen.findByText('관심 콘텐츠가 없습니다')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('mw-watch')));
  });
  it('다시 읽기 실패는 마지막 목록을 두고 알림, 첫 조회 실패에서 회복하면 화면으로 포커스', async () => {
    const store = createTestStore();
    store.fail = true;
    renderInShell(<Watch />, 'seed=42', store);
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    store.fail = false;
    fireEvent.click(retry);
    await screen.findByText('관심 콘텐츠가 없습니다');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('mw-watch')));
    fireEvent.click(screen.getByText('데이터 추가'));
    await waitFor(() => expect(removeButtons()).toHaveLength(1));
    fireEvent.click(screen.getByText('데이터 추가'));
    await waitFor(() => expect(removeButtons()).toHaveLength(2));
    // 삭제는 성공하고 뒤따르는 다시 읽기가 실패: 마지막 목록(2개)을 그대로 두고 알림을 보인다.
    store.failAfterNextWrite();
    fireEvent.click(removeButtons()[0]);
    const banner = await screen.findByTestId('mw-stale');
    expect(removeButtons()).toHaveLength(2);
    store.fail = false;
    fireEvent.click(within(banner).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(removeButtons()).toHaveLength(1));
    expect(screen.queryByTestId('mw-stale')).toBeNull();
  });
});
