// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { MockApiError } from '@shared/mock-api/types';
import type { FieldDef, HistoryEntry } from '../domain';
import type { ScoreResult } from '../score';
import { CardDialog, parseFieldErrors, type CardDialogProps } from '../src/CardDialog';
import { makeCard } from './helpers';

const FIELDS: FieldDef[] = [
  { id: 'fld-001', name: 'Platform', type: 'select', options: ['Mobile', 'PC'], hidden: false },
  { id: 'fld-002', name: 'Hidden Memo', type: 'text', options: [], hidden: true },
];
const RESULT: ScoreResult = { cardId: 'card-001', items: { fit: 70, demand: 80, timing: 90, readiness: 100, support: 60 }, total: 81, confidence: 1, grade: 's' };
const HISTORY: HistoryEntry[] = [
  { id: 'hist-001', cardId: 'card-001', cardTitle: 'Project Tide 01', at: '2026-06-30T09:05:00.000Z', action: 'update', changes: [{ field: 'owner', from: '', to: 'Demo Manager A' }], by: 'Demo Manager A' },
];

function setup(over: Partial<CardDialogProps> = {}): CardDialogProps {
  const props: CardDialogProps = {
    card: makeCard(),
    fields: FIELDS,
    onSave: vi.fn(async () => undefined),
    onDelete: vi.fn(async () => true),
    loadHistory: vi.fn(async () => HISTORY),
    score: vi.fn(async () => RESULT),
    onPatch: vi.fn(async () => true),
    onClose: vi.fn(),
    ...over,
  };
  render(
    <I18nProvider>
      <CardDialog {...props} />
    </I18nProvider>,
  );
  return props;
}

describe('CardDialog', () => {
  it('바꾼 값만 저장하고 닫는다. 숨긴 필드는 폼에 없고 출처는 읽기 전용', async () => {
    const p = setup();
    expect(screen.getByRole('dialog', { name: '카드 상세: Project Tide 01' })).toBeTruthy();
    expect(screen.getByText('출처: 직접 등록')).toBeTruthy();
    expect(screen.queryByLabelText('Hidden Memo')).toBeNull();
    fireEvent.change(screen.getByLabelText('파트너'), { target: { value: ' Studio Iris-02 ' } });
    fireEvent.change(screen.getByLabelText('별칭'), { target: { value: 'Tide, Tide One' } });
    fireEvent.click(screen.getByRole('checkbox', { name: '배너' }));
    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'PC' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
    expect(p.onSave).toHaveBeenCalledWith({ partner: 'Studio Iris-02', aliases: ['Tide', 'Tide One'], supports: ['banner'], custom: { 'fld-001': 'PC' } });
  });
  it('바꾼 값이 없으면 요청 없이 닫는다', () => {
    const p = setup();
    // 다른 값으로 바꿨다가 원래 값으로 되돌린다(같은 값을 다시 넣는 것만으로는 change 가 일어나지 않는다).
    fireEvent.change(screen.getByLabelText('파트너'), { target: { value: 'Studio Iris-02' } });
    fireEvent.change(screen.getByLabelText('파트너'), { target: { value: 'Studio Iris-01' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(p.onSave).not.toHaveBeenCalled();
    expect(p.onClose).toHaveBeenCalled();
  });
  it('입력 오류는 칸 옆에 보이고 첫 오류 칸으로 포커스를 옮긴다', async () => {
    const p = setup({
      onSave: vi.fn(async () => {
        throw new MockApiError('VALIDATION', 'title:required,custom:fld-001:invalid-value');
      }),
    });
    fireEvent.change(screen.getByLabelText('콘텐츠명'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const title = screen.getByLabelText('콘텐츠명');
    await waitFor(() => expect(title.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(title.getAttribute('aria-describedby') ?? '')?.textContent).toBe('필수 항목입니다.');
    expect(screen.getByLabelText('Platform').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(title);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(p.onClose).not.toHaveBeenCalled();
  });
  it('날짜 순서 오류(after-date)는 선공개 시작일 칸에 전용 문구로, 다른 허용되지 않는 값은 지금 문구로 보인다', async () => {
    setup({
      onSave: vi.fn(async () => {
        throw new MockApiError('VALIDATION', 'earlyDate:after-date,custom:fld-001:invalid-value');
      }),
    });
    fireEvent.change(screen.getByLabelText('선공개 시작일'), { target: { value: '2026-09-01' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const early = screen.getByLabelText('선공개 시작일');
    await waitFor(() => expect(early.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(early.getAttribute('aria-describedby') ?? '')?.textContent).toBe('선공개 시작일은 공개 예정일보다 늦을 수 없습니다.');
    const platform = screen.getByLabelText('Platform');
    expect(document.getElementById(platform.getAttribute('aria-describedby') ?? '')?.textContent).toBe('허용되지 않는 값입니다.');
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('칸에 대응하지 않는 오류와 다른 오류 코드는 알림으로 보인다', async () => {
    setup({
      onSave: vi.fn(async () => {
        throw new MockApiError('SIMULATED_TIMEOUT', 'timeout');
      }),
    });
    fireEvent.change(screen.getByLabelText('메모'), { target: { value: 'memo' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect((await screen.findByRole('alert')).textContent).toBe('저장하지 못했습니다: 시뮬레이션 타임아웃');
  });
  it('새 카드: 탭과 삭제가 없고, 기본값과 채운 값을 보낸다', async () => {
    const p = setup({ card: null });
    expect(screen.getByRole('dialog', { name: '새 카드' })).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('button', { name: '삭제' })).toBeNull();
    fireEvent.change(screen.getByLabelText('콘텐츠명'), { target: { value: 'Fresh Title' } });
    fireEvent.change(screen.getByLabelText('공개 예정일'), { target: { value: '2026-07-20' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
    expect(p.onSave).toHaveBeenCalledWith({ kind: 'release', title: 'Fresh Title', date: '2026-07-20', collab: 'undecided' });
  });
  it('변경 이력 탭: 화살표로 옮기고, 열 때 그 카드의 이력을 읽는다', async () => {
    const p = setup();
    const info = screen.getByRole('tab', { name: '정보' });
    expect(info.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(info, { key: 'ArrowRight' });
    const tab = screen.getByRole('tab', { name: '변경 이력' });
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab);
    expect(await screen.findByTestId('lc-history-entry')).toBeTruthy();
    expect(p.loadHistory).toHaveBeenCalledWith('card-001');
    expect(screen.getByRole('tabpanel', { name: '변경 이력' })).toBeTruthy();
    fireEvent.keyDown(tab, { key: 'Home' });
    expect(screen.getByRole('tab', { name: '정보' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText('파트너')).toBeTruthy();
  });
  it('삭제가 성공하면 닫는다', async () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
    expect(p.onDelete).toHaveBeenCalledWith(p.card);
  });
  it('삭제가 실패하면 열어 두고 버튼을 다시 켠다', async () => {
    const p = setup({ onDelete: vi.fn(async () => false) });
    const del = screen.getByRole('button', { name: '삭제' }) as HTMLButtonElement;
    fireEvent.click(del);
    await waitFor(() => expect(p.onDelete).toHaveBeenCalled());
    await waitFor(() => expect(del.disabled).toBe(false));
    await waitFor(() => expect(del.getAttribute('aria-disabled')).toBeNull());
    expect(p.onClose).not.toHaveBeenCalled();
  });
  it('AI 점수 탭: 점수 계산 뒤 이 등급 적용은 대화상자를 닫지 않고 등급만 패치한다', async () => {
    const p = setup();
    fireEvent.keyDown(screen.getByRole('tab', { name: '정보' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: 'AI 점수' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '점수 계산' }));
    fireEvent.click(await screen.findByRole('button', { name: '이 등급 적용' }));
    await waitFor(() => expect(p.onPatch).toHaveBeenCalledWith(p.card, { grade: 's' }));
    expect(p.onSave).not.toHaveBeenCalled();
    expect(p.onClose).not.toHaveBeenCalled();
  });
  it('고르지 않은 탭은 Tab 순서에 없고, 둘째 탭에서 Shift+Tab 은 마지막 요소로, 마지막에서 Tab 은 고른 탭으로 돈다', () => {
    setup();
    const info = screen.getByRole('tab', { name: '정보' });
    expect(info.tabIndex).toBe(0);
    expect(screen.getByRole('tab', { name: '변경 이력' }).tabIndex).toBe(-1);
    expect(screen.getByRole('tabpanel', { name: '정보' }).tabIndex).toBe(0);
    fireEvent.keyDown(info, { key: 'ArrowRight' });
    const hist = screen.getByRole('tab', { name: '변경 이력' });
    expect(hist.tabIndex).toBe(0);
    expect(info.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(hist);
    const notPrevented = fireEvent.keyDown(hist, { key: 'Tab', shiftKey: true });
    expect(notPrevented).toBe(false);
    const close = screen.getByRole('button', { name: '닫기' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Tab' });
    expect(document.activeElement).toBe(hist);
  });
  it('왼쪽 화살표는 첫 탭에서 마지막 탭으로 돈다', () => {
    setup();
    fireEvent.keyDown(screen.getByRole('tab', { name: '정보' }), { key: 'ArrowLeft' });
    const last = screen.getByRole('tab', { name: 'AI 점수' });
    expect(last.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(last);
  });
  it('오류 메시지 읽기: 아는 코드만, 키의 콜론은 마지막 콜론으로 나눈다', () => {
    expect(parseFieldErrors('title:required,owner:weird,custom:fld-001:too-long,nocolon')).toEqual({ title: 'required', 'custom:fld-001': 'too-long' });
  });
  it('폼에 없는 칸의 입력 오류가 섞이면 칸 오류와 함께 알림도 보인다', async () => {
    setup({
      onSave: vi.fn(async () => {
        throw new MockApiError('VALIDATION', 'title:required,custom:fld-002:too-long');
      }),
    });
    fireEvent.change(screen.getByLabelText('메모'), { target: { value: 'memo' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/^저장하지 못했습니다: /);
    expect(screen.getByLabelText('콘텐츠명').getAttribute('aria-invalid')).toBe('true');
  });
  it('지원 항목을 모두 끄면 빈 배열을 보낸다', async () => {
    const p = setup({ card: makeCard({ supports: ['banner'] }) });
    fireEvent.click(screen.getByRole('checkbox', { name: '배너' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ supports: [] }));
  });
  it('다시 저장하면 앞 오류를 지우고, 실패 뒤에는 버튼이 다시 켜지며, 저장 중에는 두 번 보내지 않는다', async () => {
    const onSave = vi
      .fn<CardDialogProps['onSave']>()
      .mockRejectedValueOnce(new MockApiError('SIMULATED_TIMEOUT', 'timeout'))
      .mockRejectedValueOnce(new MockApiError('VALIDATION', 'title:required'))
      .mockImplementationOnce(() => new Promise<void>(() => {}));
    setup({ onSave });
    fireEvent.change(screen.getByLabelText('메모'), { target: { value: 'memo' } });
    const save = screen.getByRole('button', { name: '저장' });
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toBeTruthy();
    await waitFor(() => expect(save.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(save);
    const title = screen.getByLabelText('콘텐츠명');
    await waitFor(() => expect(title.getAttribute('aria-invalid')).toBe('true'));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(save);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(title.getAttribute('aria-invalid')).toBeNull());
    expect(save.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: '삭제' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(save);
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    await act(async () => {});
    expect(onSave).toHaveBeenCalledTimes(3);
  });
  it('삭제 중에는 버튼을 끄지 않고(포커스 유지) 다시 눌러도 한 번만 보낸다', async () => {
    const p = setup({ onDelete: vi.fn(() => new Promise<boolean>(() => {})) });
    const del = screen.getByRole('button', { name: '삭제' }) as HTMLButtonElement;
    del.focus();
    fireEvent.click(del);
    fireEvent.click(del);
    await act(async () => {});
    expect(p.onDelete).toHaveBeenCalledTimes(1);
    expect(del.getAttribute('aria-disabled')).toBe('true');
    expect(del.disabled).toBe(false);
    expect(document.activeElement).toBe(del);
  });
  it('숫자 필드: 브라우저가 읽을 수 없다고 알리면 칸 오류를 보이고 저장하지 않는다', async () => {
    const fields: FieldDef[] = [...FIELDS, { id: 'fld-009', name: 'Size', type: 'number', options: [], hidden: false }];
    const p = setup({ card: makeCard({ custom: { 'fld-009': '5' } }), fields });
    const size = screen.getByLabelText('Size') as HTMLInputElement;
    // jsdom 은 badInput 을 만들지 않으므로 브라우저가 알려 주는 상태를 흉내 낸다.
    Object.defineProperty(size, 'validity', { configurable: true, value: { badInput: true, valid: false } });
    fireEvent.change(size, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(size.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(size.getAttribute('aria-describedby') ?? '')?.textContent).toBe('허용되지 않는 값입니다.');
    expect(document.activeElement).toBe(size);
    await act(async () => {});
    expect(p.onSave).not.toHaveBeenCalled();
    Object.defineProperty(size, 'validity', { configurable: true, value: { badInput: false, valid: true } });
    fireEvent.change(size, { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ custom: { 'fld-009': '7' } }));
  });
  it('변경 이력: 카드가 고쳐지면 다시 읽고, 읽기 실패는 다시 시도할 수 있다', async () => {
    const loadHistory = vi.fn<CardDialogProps['loadHistory']>().mockRejectedValueOnce(new MockApiError('SIMULATED_TIMEOUT', 'timeout')).mockResolvedValue(HISTORY);
    const props: CardDialogProps = {
      card: makeCard(), fields: FIELDS, onSave: vi.fn(async () => undefined), onDelete: vi.fn(async () => true), loadHistory,
      score: vi.fn(async () => RESULT), onPatch: vi.fn(async () => true), onClose: vi.fn(),
    };
    const view = render(
      <I18nProvider>
        <CardDialog {...props} />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole('tab', { name: '변경 이력' }));
    const failed = await screen.findByRole('alert');
    fireEvent.click(within(failed).getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByTestId('lc-history-entry')).toBeTruthy();
    expect(loadHistory).toHaveBeenCalledTimes(2);
    view.rerender(
      <I18nProvider>
        <CardDialog {...props} card={makeCard({ updatedAt: '2026-06-30T10:00:00.000Z' })} />
      </I18nProvider>,
    );
    await waitFor(() => expect(loadHistory).toHaveBeenCalledTimes(3));
  });
  it('담당은 담당자 목록에서 고르고(빈 값은 미지정), 목록에 없는 지금 담당은 따로 남겨 말없이 지우지 않는다', async () => {
    const p = setup({ card: makeCard({ owner: 'Former Manager' }), managers: ['Demo Manager A', 'Demo Manager B'] });
    const owner = screen.getByLabelText('담당') as HTMLSelectElement;
    expect(owner.tagName).toBe('SELECT');
    expect([...owner.options].map((o) => [o.value, o.textContent])).toEqual([
      ['', '미지정'], ['Demo Manager A', 'Demo Manager A'], ['Demo Manager B', 'Demo Manager B'], ['Former Manager', 'Former Manager'],
    ]);
    expect(owner.value).toBe('Former Manager');
    fireEvent.change(owner, { target: { value: 'Demo Manager B' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ owner: 'Demo Manager B' }));
  });
  it('담당이 목록에 있으면 추가 항목 없이 그 값을 고른 상태로 보이고, 미지정을 고르면 빈 값을 보낸다', async () => {
    const p = setup({ managers: ['Demo Manager A', 'Demo Manager B'] });
    const owner = screen.getByLabelText('담당') as HTMLSelectElement;
    expect([...owner.options].map((o) => o.value)).toEqual(['', 'Demo Manager A', 'Demo Manager B']);
    expect(owner.value).toBe('Demo Manager A');
    fireEvent.change(owner, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ owner: '' }));
  });
  it('AI 점수 탭: 저장하지 않은 고침이 있으면 점수는 저장된 내용 기준이라고 알린다', () => {
    setup();
    fireEvent.click(screen.getByRole('tab', { name: 'AI 점수' }));
    expect(screen.queryByText('점수는 저장된 내용 기준입니다')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: '정보' }));
    fireEvent.change(screen.getByLabelText('메모'), { target: { value: 'changed memo' } });
    fireEvent.click(screen.getByRole('tab', { name: 'AI 점수' }));
    expect(screen.getByText('점수는 저장된 내용 기준입니다')).toBeTruthy();
    // 원래 값으로 되돌리면 고침이 없으므로 알림도 사라진다.
    fireEvent.click(screen.getByRole('tab', { name: '정보' }));
    fireEvent.change(screen.getByLabelText('메모'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('tab', { name: 'AI 점수' }));
    expect(screen.queryByText('점수는 저장된 내용 기준입니다')).toBeNull();
  });
});
