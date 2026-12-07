// @vitest-environment jsdom
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { InboxItem } from '../domain';
import { Inbox, type InboxProps } from '../src/Inbox';
import { makeCard } from './helpers';

const base = { feedId: 'feed-x', date: '2026-06-28', text: '[가상 뉴스] sample', match: null } as const;
const ITEMS: InboxItem[] = [
  { ...base, id: 'inb-a', source: 'store', status: 'new', text: '[가상 스토어 목록] item a' },
  {
    ...base, id: 'inb-b', source: 'store', status: 'extracted',
    extraction: { ok: true, title: 'Project Tide 01', date: '2026-07-09', partner: null, productId: 'pid-1001', link: null, kind: null, confidence: 0.6, signals: ['title', 'date'] },
    match: { cardId: 'card-001', title: 'Project Tide 01', by: 'product-id' },
  },
  { ...base, id: 'inb-c', source: 'news', status: 'failed', extraction: { ok: false, reason: 'no-date', confidence: 0, signals: ['title'] } },
  { ...base, id: 'inb-g', source: 'news', status: 'new', text: '[가상 뉴스] item g' },
  { ...base, id: 'inb-d', source: 'news', status: 'approved', cardId: 'card-001', merged: ['date'] },
  { ...base, id: 'inb-e', source: 'meeting', status: 'approved', cardId: 'card-041' },
  { ...base, id: 'inb-f', source: 'meeting', status: 'rejected' },
];

function setup(over: Partial<InboxProps> = {}): InboxProps {
  const props: InboxProps = {
    items: ITEMS,
    pending: { store: 3, news: 8, meeting: 0 },
    cards: [makeCard()],
    fields: [],
    onExtract: vi.fn(async () => true),
    onApprove: vi.fn(async () => undefined),
    onReject: vi.fn(async () => true),
    ...over,
  };
  render(
    <I18nProvider>
      <Inbox {...props} />
    </I18nProvider>,
  );
  return props;
}
const itemOf = (id: string) => screen.getAllByTestId('lc-inbox-item').find((x) => x.getAttribute('data-item-id') === id)!;
const buttons = (id: string) => within(itemOf(id)).queryAllByRole('button').map((b) => b.textContent);

describe('Inbox', () => {
  it('상태·남은 소식·처리할 항목 수와 상태별 버튼', () => {
    setup();
    expect(screen.getByText('아직 가져오지 않은 소식: 스토어 목록 3건 · 뉴스 8건 · 회의록 0건')).toBeTruthy();
    expect(screen.getByText('처리할 항목 4건')).toBeTruthy();
    expect(screen.getAllByTestId('lc-inbox-item').map((x) => x.getAttribute('data-status'))).toEqual(['new', 'extracted', 'failed', 'new', 'approved', 'approved', 'rejected']);
    expect(buttons('inb-a')).toEqual(['추출', '반려']);
    expect(buttons('inb-b')).toEqual(['검토·승인', '반려']);
    expect(buttons('inb-c')).toEqual(['추출', '검토·승인', '반려']);
    expect(buttons('inb-d')).toEqual([]);
    expect(buttons('inb-f')).toEqual([]);
    expect(within(itemOf('inb-b')).getByText('추출: Project Tide 01 · 2026-07-09 · 신뢰도 60%')).toBeTruthy();
    expect(within(itemOf('inb-b')).getByText('신뢰도가 낮습니다. 검토할 때 원문과 대조해 확인하세요.')).toBeTruthy();
    expect(within(itemOf('inb-b')).getByText('일치 후보: Project Tide 01 (상품 ID)')).toBeTruthy();
    expect(within(itemOf('inb-c')).getByText('날짜를 찾지 못했습니다')).toBeTruthy();
    expect(within(itemOf('inb-d')).getByText('기존 카드에 합침: 공개 예정일')).toBeTruthy();
    expect(within(itemOf('inb-d')).getByText('별칭·메모에 더한 내용은 채운 빈칸에 들지 않습니다. 카드 변경 이력에서 확인하세요.')).toBeTruthy();
    expect(within(itemOf('inb-e')).getByText('새 카드로 등록함')).toBeTruthy();
    expect(within(itemOf('inb-f')).getByText('반려됨')).toBeTruthy();
  });
  it('새 항목 모두 추출은 새 항목을 차례로 추출한다', async () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: '새 항목 모두 추출' }));
    await waitFor(() => expect(p.onExtract).toHaveBeenCalledTimes(2));
    expect((p.onExtract as ReturnType<typeof vi.fn>).mock.calls.map(([item]) => (item as InboxItem).id)).toEqual(['inb-a', 'inb-g']);
  });
  it('검토·승인은 검토 대화상자를 열고, 반려는 onReject', async () => {
    const p = setup();
    fireEvent.click(within(itemOf('inb-b')).getByRole('button', { name: '반려' }));
    await waitFor(() => expect(p.onReject).toHaveBeenCalledWith(ITEMS[1]));
    fireEvent.click(within(itemOf('inb-b')).getByRole('button', { name: '검토·승인' }));
    const dialog = await screen.findByRole('dialog', { name: '소식 검토' });
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(p.onApprove).toHaveBeenCalledWith(ITEMS[1], expect.objectContaining({ title: 'Project Tide 01', productId: 'pid-1001', kind: null })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('수신함이 비면 안내 문구', () => {
    setup({ items: [] });
    expect(screen.getByText('수신함이 비었습니다. 위의 원천 잡을 실행하면 소식이 들어옵니다.')).toBeTruthy();
    // 바쁜 동안 잠그는 버튼과 같이 disabled 대신 aria-disabled 를 쓴다(2026-12-07 리뷰 수정). 옛 기대값은 disabled === true.
    expect(screen.getByRole('button', { name: '새 항목 모두 추출' }).getAttribute('aria-disabled')).toBe('true');
  });
});

/** 처리하면 목록을 다시 읽는 부모처럼 항목 상태를 바꾼다. */
function StatefulInbox({ initial, onReject }: { initial: InboxItem[]; onReject?: () => void }) {
  const [items, setItems] = useState(initial);
  const setStatus = (itemId: string, status: InboxItem['status']) =>
    setItems((prev) => {
      const next = prev.map((x) => (x.id === itemId ? ({ ...x, status } as InboxItem) : x));
      // API 처럼 처리할 항목을 위로.
      return [...next.filter((x) => x.status === 'new' || x.status === 'extracted' || x.status === 'failed'), ...next.filter((x) => x.status === 'approved' || x.status === 'rejected')];
    });
  return (
    <Inbox
      items={items}
      pending={{ store: 0, news: 0, meeting: 0 }}
      cards={[makeCard()]}
      fields={[]}
      onExtract={async (item) => {
        setStatus(item.id, 'extracted');
        return true;
      }}
      onApprove={async (item) => setStatus(item.id, 'approved')}
      onReject={async (item) => {
        onReject?.();
        setStatus(item.id, 'rejected');
        return true;
      }}
    />
  );
}
const renderStateful = (initial: InboxItem[]) =>
  render(
    <I18nProvider>
      <StatefulInbox initial={initial} />
    </I18nProvider>,
  );
const deferred = () => {
  let resolve!: (v: boolean) => void;
  const promise = new Promise<boolean>((r) => (resolve = r));
  return { promise, resolve };
};

describe('Inbox 잠금·포커스', () => {
  it('추출 결과(성공·실패)에는 AI 시뮬레이션 배지를 붙인다', () => {
    setup();
    expect(within(itemOf('inb-b')).getByTestId('ai-sim-badge').textContent).toBe('AI 시뮬레이션');
    expect(within(itemOf('inb-c')).getByTestId('ai-sim-badge')).toBeTruthy();
    expect(within(itemOf('inb-a')).queryByTestId('ai-sim-badge')).toBeNull();
    expect(within(itemOf('inb-d')).queryByTestId('ai-sim-badge')).toBeNull();
  });
  it('채운 빈칸이 없는 병합은 채운 빈칸 없음으로 보인다', () => {
    setup({ items: [{ ...base, id: 'inb-h', source: 'news', status: 'approved', cardId: 'card-001', merged: [] }] });
    expect(within(itemOf('inb-h')).getByText('기존 카드에 합침(채운 빈칸 없음)')).toBeTruthy();
  });
  it('모두 추출은 한 번에 하나씩 보내고, 그동안 항목 버튼과 모두 추출은 잠긴다', async () => {
    const waits: ReturnType<typeof deferred>[] = [];
    let active = 0;
    let peak = 0;
    const onExtract = vi.fn(async () => {
      active += 1;
      peak = Math.max(peak, active);
      const d = deferred();
      waits.push(d);
      const ok = await d.promise;
      active -= 1;
      return ok;
    });
    const p = setup({ onExtract });
    const all = screen.getByRole('button', { name: '새 항목 모두 추출' });
    fireEvent.click(all);
    await waitFor(() => expect(onExtract).toHaveBeenCalledTimes(1));
    expect(all.getAttribute('aria-disabled')).toBe('true');
    for (const id of ['inb-a', 'inb-b', 'inb-c', 'inb-g']) {
      expect(within(itemOf(id)).getAllByRole('button').every((b) => b.getAttribute('aria-disabled') === 'true')).toBe(true);
    }
    fireEvent.click(all);
    fireEvent.click(within(itemOf('inb-b')).getByRole('button', { name: '반려' }));
    fireEvent.click(within(itemOf('inb-g')).getByRole('button', { name: '추출' }));
    fireEvent.click(within(itemOf('inb-b')).getByRole('button', { name: '검토·승인' }));
    expect(onExtract).toHaveBeenCalledTimes(1);
    expect(p.onReject).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => waits[0].resolve(true));
    await waitFor(() => expect(onExtract).toHaveBeenCalledTimes(2));
    expect(peak).toBe(1);
    await act(async () => waits[1].resolve(false));
    await waitFor(() => expect(all.getAttribute('aria-disabled')).toBeNull());
    expect(peak).toBe(1);
    expect(within(itemOf('inb-b')).getByRole('button', { name: '반려' }).getAttribute('aria-disabled')).toBeNull();
  });
  it('처리 중인 항목 버튼은 다시 눌러도 한 번만 보내고 포커스가 남는다', async () => {
    const d = deferred();
    const onExtract = vi.fn(() => d.promise);
    setup({ onExtract });
    const btn = within(itemOf('inb-a')).getByRole('button', { name: '추출' });
    act(() => btn.focus());
    fireEvent.click(btn);
    fireEvent.click(btn);
    fireEvent.click(within(itemOf('inb-a')).getByRole('button', { name: '반려' }));
    expect(onExtract).toHaveBeenCalledTimes(1);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(btn);
    // 다른 항목은 잠기지 않는다.
    expect(within(itemOf('inb-g')).getByRole('button', { name: '추출' }).getAttribute('aria-disabled')).toBeNull();
    await act(async () => d.resolve(false));
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    expect(document.activeElement).toBe(btn);
  });
  it('처리 뒤 누른 버튼이 사라지면 같은 항목의 다음 버튼 → 다른 열린 항목 → 수신함 제목으로 포커스를 옮긴다', async () => {
    renderStateful([
      { ...base, id: 'inb-a', source: 'store', status: 'new' },
      { ...base, id: 'inb-g', source: 'news', status: 'new' },
    ]);
    const extract = within(itemOf('inb-a')).getByRole('button', { name: '추출' });
    act(() => extract.focus());
    fireEvent.click(extract);
    await waitFor(() => expect(itemOf('inb-a').getAttribute('data-status')).toBe('extracted'));
    await waitFor(() => expect(document.activeElement).toBe(within(itemOf('inb-a')).getByRole('button', { name: '검토·승인' })));
    fireEvent.click(within(itemOf('inb-a')).getByRole('button', { name: '반려' }));
    await waitFor(() => expect(itemOf('inb-a').getAttribute('data-status')).toBe('rejected'));
    await waitFor(() => expect(document.activeElement).toBe(within(itemOf('inb-g')).getByRole('button', { name: '추출' })));
    fireEvent.click(within(itemOf('inb-g')).getByRole('button', { name: '추출' }));
    await waitFor(() => expect(document.activeElement).toBe(within(itemOf('inb-g')).getByRole('button', { name: '검토·승인' })));
    fireEvent.click(document.activeElement as HTMLElement);
    const dialog = await screen.findByRole('dialog', { name: '소식 검토' });
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(itemOf('inb-g').getAttribute('data-status')).toBe('approved'));
    const heading = screen.getByRole('heading', { name: /^수신함/ });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(heading.tabIndex).toBe(-1);
  });
});
