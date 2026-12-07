// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadCsv } from '@shared/demo-kit/csv';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { BoardData, Card, FieldDef } from '../domain';
import { EMPTY, NO_FILTERS } from '../src/listModel';
import { ListView, type ListViewProps } from '../src/ListView';
import { makeCard } from './helpers';

vi.mock('@shared/demo-kit/csv', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/demo-kit/csv')>()),
  downloadCsv: vi.fn(),
}));

const FIELDS: FieldDef[] = [{ id: 'fld-001', name: 'Platform', type: 'select', options: ['Mobile', 'PC'], hidden: false }];
const CARDS: Card[] = [
  makeCard({ id: 'card-001', title: 'Project Tide 01', date: '2026-07-10', owner: 'Demo Manager A', collab: 'undecided' }),
  makeCard({ id: 'card-002', title: 'Project Echo 02', date: '2026-07-01', owner: '', collab: 'review' }),
  makeCard({ id: 'card-003', title: 'Project Rift 03', date: '', owner: 'Demo Manager B', collab: 'active', supports: ['banner'] }),
];
const board = (cards: Card[]): BoardData => ({
  cards, today: '2026-06-30', managers: ['Demo Manager A', 'Demo Manager B'], partners: [{ name: 'Studio Iris-01', country: 'KR' }], fields: FIELDS, actor: 'Demo Manager A',
});

function setup(over: Partial<ListViewProps> = {}) {
  const props: ListViewProps = {
    cards: CARDS, scope: CARDS, board: board(CARDS), filters: NO_FILTERS,
    onFilters: vi.fn(), onOpen: vi.fn(), onPatch: vi.fn(async () => true), onBulk: vi.fn(async () => true), ...over,
  };
  render(
    <I18nProvider>
      <ListView {...props} />
    </I18nProvider>,
  );
  return props;
}
const rowIds = () => screen.getAllByTestId('lc-row').map((r) => r.getAttribute('data-card-id'));

afterEach(() => localStorage.clear());

describe('ListView', () => {
  it('기본 열, 날짜 순(미정은 맨 뒤), N 배지, 제목을 누르면 연다', () => {
    const p = setup();
    expect(screen.getByRole('table', { name: '공개 일정 카드 목록' })).toBeTruthy();
    for (const col of ['콘텐츠명', '파트너', '담당', '내부 등급', '공개 예정일', 'D-day', '출처', '협업 상태', '지원 항목', 'Platform']) {
      expect(screen.getByRole('button', { name: `${col} 열 메뉴` })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: '메모 열 메뉴' })).toBeNull();
    expect(rowIds()).toEqual(['card-002', 'card-001', 'card-003']);
    const row = screen.getAllByTestId('lc-row')[1];
    expect(within(row).getByText('미판단 카드')).toBeTruthy();
    expect(within(row).getByText('D-10')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Project Tide 01' }));
    expect(p.onOpen).toHaveBeenCalledWith(CARDS[0]);
  });
  it('검색은 조건을 알리고, 적용 중인 조건은 칩으로 보여 지울 수 있다', () => {
    const p = setup();
    fireEvent.change(screen.getByRole('searchbox', { name: '검색' }), { target: { value: 'tide' } });
    expect(p.onFilters).toHaveBeenCalledWith({ ...NO_FILTERS, search: 'tide' });
  });
  it('조건 칩: 하나씩 지우기와 모두 지우기', () => {
    const filters = { search: 'tide', period: { from: '2026-07-01', to: '2026-07-31' }, values: { owner: [EMPTY] } };
    const p = setup({ filters });
    expect(screen.getByRole('button', { name: '조건 지우기: 기간: 2026-07-01 ~ 2026-07-31' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '조건 지우기: 담당: (빈 값)' }));
    expect(p.onFilters).toHaveBeenLastCalledWith({ ...filters, values: {} });
    fireEvent.click(screen.getByRole('button', { name: '조건 모두 지우기' }));
    expect(p.onFilters).toHaveBeenLastCalledWith(NO_FILTERS);
  });
  it('열 머리 메뉴: 내림차순 정렬(빈 값은 맨 뒤)과 값 체크 필터', () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: '공개 예정일 열 메뉴' }));
    fireEvent.click(screen.getByRole('button', { name: '내림차순 정렬' }));
    expect(rowIds()).toEqual(['card-001', 'card-002', 'card-003']);
    expect(screen.getByRole('button', { name: '공개 예정일 열 메뉴' }).closest('th')?.getAttribute('aria-sort')).toBe('descending');
    fireEvent.click(screen.getByRole('button', { name: '담당 열 메뉴' }));
    const input = screen.getByRole('combobox', { name: '담당 값 거르기' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(p.onFilters).toHaveBeenCalledWith({ ...NO_FILTERS, values: { owner: ['Demo Manager A'] } });
  });
  it('여러 줄 선택 → 담당 일괄 변경·선택 삭제(성공하면 선택 해제)', async () => {
    const p = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: '선택: Project Tide 01' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '선택: Project Rift 03' }));
    expect(screen.getByText('2개 선택')).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: '모두 선택' }) as HTMLInputElement).indeterminate).toBe(true);
    fireEvent.change(screen.getByRole('combobox', { name: '담당 일괄 변경' }), { target: { value: 'Demo Manager B' } });
    fireEvent.click(screen.getByRole('button', { name: '담당 바꾸기' }));
    expect(p.onBulk).toHaveBeenCalledWith(['card-001', 'card-003'], { patch: { owner: 'Demo Manager B' } });
    // 일괄 작업은 앞 요청이 끝날 때까지 다음 요청을 막으므로(2026-12-07 리뷰 수정) 끝나기를 기다린다.
    await waitFor(() => expect(screen.getByRole('button', { name: '선택 삭제' }).getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '선택 삭제' }));
    expect(p.onBulk).toHaveBeenLastCalledWith(['card-001', 'card-003'], { remove: true });
    await waitFor(() => expect(screen.queryByText('2개 선택')).toBeNull());
    fireEvent.click(screen.getByRole('checkbox', { name: '모두 선택' }));
    expect(screen.getByText('3개 선택')).toBeTruthy();
  });
  it('칸 바로 고치기·배지 메뉴·사용자 정의 필드가 카드 패치를 알린다', () => {
    const p = setup();
    // 동작 변경(#64): 접근 이름에 지금 값
    fireEvent.click(screen.getByRole('button', { name: '담당 고치기: Project Echo 02, 지금 비어 있음' }));
    fireEvent.change(screen.getByRole('combobox', { name: '담당 고치기: Project Echo 02' }), { target: { value: 'Demo Manager A' } });
    expect(p.onPatch).toHaveBeenCalledWith(CARDS[1], { owner: 'Demo Manager A' });
    fireEvent.click(screen.getByRole('button', { name: '협업 상태 바꾸기: Project Echo 02, 지금 검토' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '진행' }));
    expect(p.onPatch).toHaveBeenCalledWith(CARDS[1], { collab: 'active' });
    fireEvent.click(screen.getByRole('button', { name: 'Platform 고치기: Project Echo 02, 지금 비어 있음' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Platform 고치기: Project Echo 02' }), { target: { value: 'PC' } });
    expect(p.onPatch).toHaveBeenCalledWith(CARDS[1], { custom: { 'fld-001': 'PC' } });
  });
  it('CSV(화면 전체·선택 행), 키보드 폭 조절은 브라우저에 저장, 열 설정 대화상자', () => {
    setup();
    const download = vi.mocked(downloadCsv);
    download.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'CSV(화면 전체)' }));
    expect(download.mock.calls[0][1].trim().split('\r\n')).toHaveLength(4);
    expect((screen.getByRole('button', { name: 'CSV(선택 행)' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: '선택: Project Echo 02' }));
    fireEvent.click(screen.getByRole('button', { name: 'CSV(선택 행)' }));
    expect(download.mock.calls[1][1].trim().split('\r\n')).toHaveLength(2);
    fireEvent.keyDown(screen.getByRole('separator', { name: '담당 열 폭' }), { key: 'ArrowRight' });
    const saved = JSON.parse(localStorage.getItem('launch-calendar:list-columns') ?? '[]') as { key: string; width: number }[];
    // 동작 변경(검토 6b): 담당·파트너 열 기본 폭 140 -> 170(이 데모에서 정한 값). 조절 폭(±20, 끌기 +50)은 그대로
    expect(saved.find((c) => c.key === 'owner')?.width).toBe(190);
    fireEvent.click(screen.getByRole('button', { name: '열 설정' }));
    expect(screen.getByRole('dialog', { name: '열 설정' })).toBeTruthy();
  });
  it('조건 칩: 검색·기간 칩은 그 조건만 지운다', () => {
    const filters = { search: 'tide', period: { from: '2026-07-01', to: '2026-07-31' }, values: { owner: [EMPTY] } };
    const p = setup({ filters });
    fireEvent.click(screen.getByRole('button', { name: '조건 지우기: 검색: tide' }));
    expect(p.onFilters).toHaveBeenLastCalledWith({ ...filters, search: '' });
    fireEvent.click(screen.getByRole('button', { name: '조건 지우기: 기간: 2026-07-01 ~ 2026-07-31' }));
    expect(p.onFilters).toHaveBeenLastCalledWith({ ...filters, period: null });
  });
  it('건수만 알림 영역에 있고 조건 칩 글자는 알림 영역 밖에 있다', () => {
    setup({ filters: { search: 'tide', period: null, values: {} } });
    const live = document.querySelectorAll('[aria-live]');
    expect(live).toHaveLength(1);
    expect(live[0].textContent).toBe('3장');
    expect(live[0].closest('.lc-list-count')?.textContent).toContain('검색: tide');
  });
  it('오름차순 정렬은 aria-sort ascending, 값 필터는 다른 열의 필터를 지키고 값 목록은 종류만 거른 카드에서 만든다', () => {
    const scope = [...CARDS, makeCard({ id: 'card-009', title: 'Project Far 09', owner: 'Demo Manager C' })];
    const filters = { ...NO_FILTERS, values: { collab: ['review'] } };
    const p = setup({ scope, filters });
    fireEvent.click(screen.getByRole('button', { name: '공개 예정일 열 메뉴' }));
    fireEvent.click(screen.getByRole('button', { name: '오름차순 정렬' }));
    expect(screen.getByRole('button', { name: '공개 예정일 열 메뉴' }).closest('th')?.getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(screen.getByRole('button', { name: '담당 열 메뉴' }));
    const input = screen.getByRole('combobox', { name: '담당 값 거르기' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: /Demo Manager C/ })).toBeTruthy();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(p.onFilters).toHaveBeenLastCalledWith({ ...NO_FILTERS, values: { collab: ['review'], owner: ['Demo Manager A'] } });
  });
  it('상품 ID·선공개 시작일·국가 칸은 각자의 필드를 패치한다', async () => {
    localStorage.setItem(
      'launch-calendar:list-columns',
      JSON.stringify(['title', 'productId', 'earlyDate', 'country'].map((key) => ({ key, visible: true, width: 140 }))),
    );
    const p = setup();
    // 동작 변경(#64): 접근 이름에 지금 값
    fireEvent.click(screen.getByRole('button', { name: '상품 ID 고치기: Project Echo 02, 지금 pid-1001' }));
    const pid = screen.getByRole('textbox', { name: '상품 ID 고치기: Project Echo 02' });
    fireEvent.change(pid, { target: { value: 'pid-2002' } });
    fireEvent.keyDown(pid, { key: 'Enter' });
    await waitFor(() => expect(p.onPatch).toHaveBeenCalledWith(CARDS[1], { productId: 'pid-2002' }));
    fireEvent.click(screen.getByRole('button', { name: '선공개 시작일 고치기: Project Echo 02, 지금 비어 있음' }));
    const early = screen.getByLabelText('선공개 시작일 고치기: Project Echo 02');
    fireEvent.change(early, { target: { value: '2026-06-25' } });
    fireEvent.keyDown(early, { key: 'Enter' });
    await waitFor(() => expect(p.onPatch).toHaveBeenCalledWith(CARDS[1], { earlyDate: '2026-06-25' }));
    fireEvent.click(screen.getByRole('button', { name: '국가 고치기: Project Echo 02, 지금 한국' }));
    fireEvent.change(screen.getByRole('combobox', { name: '국가 고치기: Project Echo 02' }), { target: { value: 'JP' } });
    await waitFor(() => expect(p.onPatch).toHaveBeenCalledWith(CARDS[1], { country: 'JP' }));
  });
  it('CSV 는 보이는 열만, 폭은 왼쪽 화살표로 줄이고 끌어서 바꾼 폭도 저장한다', () => {
    setup();
    const download = vi.mocked(downloadCsv);
    download.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'CSV(화면 전체)' }));
    const header = download.mock.calls[0][1].split('\r\n')[0];
    expect(header).toContain('콘텐츠명');
    expect(header).not.toContain('메모');
    const saved = () => JSON.parse(localStorage.getItem('launch-calendar:list-columns') ?? '[]') as { key: string; width: number }[];
    fireEvent.keyDown(screen.getByRole('separator', { name: '담당 열 폭' }), { key: 'ArrowLeft' });
    // 동작 변경(검토 6b): 담당·파트너 열 기본 폭 140 -> 170(이 데모에서 정한 값). 조절 폭(±20, 끌기 +50)은 그대로
    expect(saved().find((c) => c.key === 'owner')?.width).toBe(150);
    const sep = screen.getByRole('separator', { name: '파트너 열 폭' });
    fireEvent(sep, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 100 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 150 }));
    expect(sep.getAttribute('aria-valuenow')).toBe('220');
    fireEvent(window, new MouseEvent('pointerup', {}));
    expect(saved().find((c) => c.key === 'partner')?.width).toBe(220);
  });
  it('선택: 삭제가 실패하면 선택을 남기고, 선택 해제로 지우며, 걸러져 사라진 줄은 선택에서 빠진다', async () => {
    const onBulk = vi.fn(async () => false);
    const props: ListViewProps = { cards: CARDS, scope: CARDS, board: board(CARDS), filters: NO_FILTERS, onFilters: vi.fn(), onOpen: vi.fn(), onPatch: vi.fn(async () => true), onBulk };
    const view = render(
      <I18nProvider>
        <ListView {...props} />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: '선택: Project Tide 01' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '선택: Project Echo 02' }));
    fireEvent.click(screen.getByRole('button', { name: '선택 삭제' }));
    await waitFor(() => expect(onBulk).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(screen.getByText('2개 선택')).toBeTruthy();
    view.rerender(
      <I18nProvider>
        <ListView {...props} cards={[CARDS[1], CARDS[2]]} />
      </I18nProvider>,
    );
    expect(screen.getByText('1개 선택')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '선택 삭제' }));
    await waitFor(() => expect(onBulk).toHaveBeenLastCalledWith(['card-002'], { remove: true }));
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: '선택 해제' }));
    expect(screen.queryByText(/개 선택$/)).toBeNull();
  });
  it('일괄 작업 중에는 다시 눌러도 보내지 않는다(버튼은 aria-disabled, 포커스 유지)', async () => {
    let finish: (ok: boolean) => void = () => {};
    const onBulk = vi.fn(() => new Promise<boolean>((r) => (finish = r)));
    setup({ onBulk });
    fireEvent.click(screen.getByRole('checkbox', { name: '선택: Project Tide 01' }));
    const del = screen.getByRole('button', { name: '선택 삭제' });
    del.focus();
    fireEvent.click(del);
    fireEvent.click(del);
    fireEvent.change(screen.getByRole('combobox', { name: '담당 일괄 변경' }), { target: { value: 'Demo Manager B' } });
    fireEvent.click(screen.getByRole('button', { name: '담당 바꾸기' }));
    expect(onBulk).toHaveBeenCalledTimes(1);
    expect(del.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: '담당 바꾸기' }).getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(del);
    await act(async () => finish(false));
    expect(del.getAttribute('aria-disabled')).toBeNull();
  });
  it('담당 일괄 변경은 기본값이 없고, 고르기 전에는 바꾸지 않으며, 담당 비우기는 따로 고른다', async () => {
    const p = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: '선택: Project Tide 01' }));
    const select = screen.getByRole('combobox', { name: '담당 일괄 변경' }) as HTMLSelectElement;
    expect(select.value).toBe('');
    expect((select.selectedOptions[0] as HTMLOptionElement).disabled).toBe(true);
    const apply = screen.getByRole('button', { name: '담당 바꾸기' });
    expect(apply.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(apply);
    expect(p.onBulk).not.toHaveBeenCalled();
    const clear = within(select).getByRole('option', { name: '(없음)' }) as HTMLOptionElement;
    fireEvent.change(select, { target: { value: clear.value } });
    expect(apply.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(apply);
    await waitFor(() => expect(p.onBulk).toHaveBeenCalledWith(['card-001'], { patch: { owner: '' } }));
  });
});

describe('ListView 가로 스크롤 표시', () => {
  /** jsdom 은 배치를 하지 않으므로 표 감싸개의 크기와 스크롤 위치를 직접 정한다. */
  function sizeWrap(wrap: HTMLElement, scrollWidth: number, clientWidth: number, scrollLeft: number) {
    Object.defineProperty(wrap, 'scrollWidth', { configurable: true, value: scrollWidth });
    Object.defineProperty(wrap, 'clientWidth', { configurable: true, value: clientWidth });
    Object.defineProperty(wrap, 'scrollLeft', { configurable: true, writable: true, value: scrollLeft });
  }
  it('오른쪽에 더 볼 열이 있으면 표 틀에 오른쪽 그림자 표시를 붙이고, 끝까지 스크롤하면 뗀다', () => {
    setup();
    const wrap = document.querySelector<HTMLElement>('.lc-list-wrap')!;
    const frame = wrap.closest<HTMLElement>('.lc-list-frame')!;
    expect(frame).not.toBeNull();
    sizeWrap(wrap, 1200, 600, 0);
    fireEvent.scroll(wrap);
    expect(frame.classList.contains('has-more-right')).toBe(true);
    sizeWrap(wrap, 1200, 600, 600);
    fireEvent.scroll(wrap);
    expect(frame.classList.contains('has-more-right')).toBe(false);
    sizeWrap(wrap, 600, 600, 0);
    fireEvent(window, new Event('resize'));
    expect(frame.classList.contains('has-more-right')).toBe(false);
  });
});
