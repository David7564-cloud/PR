// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { MockApiError } from '@shared/mock-api/types';
import type { InboxItem } from '../domain';
import { initialInput, ReviewDialog, type ReviewDialogProps } from '../src/ReviewDialog';
import { makeCard } from './helpers';

const CARDS = [makeCard({ id: 'card-001', title: 'Project Tide 01', productId: 'pid-1001', link: '', date: '2026-07-05' })];
// 스토어 목록의 신규 출시 문장에는 종류 낱말이 없어 추출 결과의 종류는 null 이다.
const ITEM: InboxItem = {
  id: 'inb-feed-001',
  feedId: 'feed-001',
  date: '2026-06-28',
  source: 'store',
  text: '[가상 스토어 목록] Project Tide 01 · Studio Iris-01 · 공개 예정 2026-07-09 · 상품 ID pid-1001 · 링크 vstore/project-tide-01',
  status: 'extracted',
  extraction: {
    ok: true, title: 'Project Tide 01', date: '2026-07-09', partner: 'Studio Iris-01', productId: 'pid-1001', link: 'vstore/project-tide-01',
    kind: null, confidence: 0.9, signals: ['title', 'partner', 'date', 'product-id', 'link'],
  },
  match: { cardId: 'card-001', title: 'Project Tide 01', by: 'product-id' },
};
const FAILED: InboxItem = {
  ...ITEM, id: 'inb-feed-002', feedId: 'feed-002', status: 'failed', match: null,
  extraction: { ok: false, reason: 'no-date', confidence: 0, signals: ['title'] },
};

function setup(over: Partial<ReviewDialogProps> = {}): ReviewDialogProps {
  const props: ReviewDialogProps = { item: ITEM, cards: CARDS, fields: [], onApprove: vi.fn(async () => undefined), onClose: vi.fn(), ...over };
  render(
    <I18nProvider>
      <ReviewDialog {...props} />
    </I18nProvider>,
  );
  return props;
}

describe('ReviewDialog', () => {
  it('추출 값으로 채워 열고, 합칠 카드·기준·채울 빈칸을 미리 보인 뒤 승인한다', async () => {
    const p = setup();
    expect(screen.getByRole('dialog', { name: '소식 검토' })).toBeTruthy();
    expect(screen.getByText(ITEM.text)).toBeTruthy();
    expect(screen.getByText('추출 신뢰도 90%')).toBeTruthy();
    expect((screen.getByLabelText('상품 ID') as HTMLInputElement).value).toBe('pid-1001');
    expect(screen.getByText("기존 카드 'Project Tide 01' 에 합칩니다(기준: 상품 ID).")).toBeTruthy();
    expect(screen.getByText('비어 있는 칸만 채웁니다: 링크')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
    expect(p.onApprove).toHaveBeenCalledWith(initialInput(ITEM));
  });
  it('값을 고치면 미리보기를 다시 계산한다', () => {
    setup();
    fireEvent.change(screen.getByLabelText('상품 ID'), { target: { value: 'pid-7777' } });
    fireEvent.change(screen.getByLabelText('콘텐츠명'), { target: { value: 'Brand New 01' } });
    expect(screen.getByText('일치하는 카드가 없어 자동수집 구간에 미판단 카드로 새로 만듭니다.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('콘텐츠명'), { target: { value: ' project tide 01 ' } });
    expect(screen.getByText("기존 카드 'Project Tide 01' 에 합칩니다(기준: 이름·별칭).")).toBeTruthy();
  });
  it('추출 실패 항목은 빈 값으로 열고, 입력 오류는 칸 옆에 보인다', async () => {
    const p = setup({
      item: FAILED,
      onApprove: vi.fn(async () => {
        throw new MockApiError('VALIDATION', 'title:required');
      }),
    });
    expect(screen.getByText('추출 실패: 날짜를 찾지 못했습니다. 원문을 보고 직접 채워 주세요.')).toBeTruthy();
    expect((screen.getByLabelText('콘텐츠명') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '승인하고 반영' }));
    const title = screen.getByLabelText('콘텐츠명');
    await waitFor(() => expect(title.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(title.getAttribute('aria-describedby') ?? '')?.textContent).toBe('필수 항목입니다.');
    expect(document.activeElement).toBe(title);
    expect(p.onClose).not.toHaveBeenCalled();
  });
  it('신뢰도가 낮으면 안내하고, 다른 오류는 알림으로 보인다', async () => {
    setup({
      item: { ...ITEM, extraction: { ...(ITEM.extraction as Extract<InboxItem['extraction'], { ok: true }>), confidence: 0.6 } },
      onApprove: vi.fn(async () => {
        throw new MockApiError('INVALID_STATE', 'done');
      }),
    });
    expect(screen.getByText('추출 신뢰도 60%')).toBeTruthy();
    expect(screen.getByText('신뢰도가 낮습니다. 값을 원문과 대조해 확인하세요.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '승인하고 반영' }));
    expect((await screen.findByRole('alert')).textContent).toBe('승인하지 못했습니다: 처리할 수 없는 상태');
  });
  it('종류가 없는 추출 결과는 알 수 없음으로 열고, 승인 요청에 종류 null 을 그대로 보낸다', async () => {
    const p = setup();
    const kind = screen.getByLabelText('종류') as HTMLSelectElement;
    expect(kind.value).toBe('');
    expect(kind.selectedOptions[0].textContent).toBe('알 수 없음');
    expect([...kind.options].map((o) => o.value)).toEqual(['', 'release', 'update']);
    fireEvent.change(kind, { target: { value: 'update' } });
    fireEvent.change(kind, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
    expect(p.onApprove).toHaveBeenCalledWith(expect.objectContaining({ kind: null, title: 'Project Tide 01' }));
  });
  it('종류를 고르면 그 값을 보낸다', async () => {
    const p = setup();
    fireEvent.change(screen.getByLabelText('종류'), { target: { value: 'update' } });
    fireEvent.click(screen.getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
    expect(p.onApprove).toHaveBeenCalledWith(expect.objectContaining({ kind: 'update' }));
  });
  it('별칭·메모에 더하는 내용은 채울 빈칸과 따로 알린다', () => {
    setup({ cards: [makeCard({ id: 'card-001', title: 'Tide Origin', aliases: [], productId: 'pid-1001', link: 'vstore/project-tide-01', note: '' })] });
    expect(screen.getByText('채울 빈칸이 없습니다. 이미 있는 값은 바꾸지 않습니다.')).toBeTruthy();
    expect(screen.getByText('별칭에 더합니다: Project Tide 01')).toBeTruthy();
    // 동작 변경(공개 전 리뷰): 미리보기의 출처 표시는 원천 코드 대신 화면 언어의 원천 이름(메모에 저장하는 값은 그대로 코드)
    expect(screen.getByText('메모 끝에 출처 표시를 붙입니다: [스토어 목록 2026-06-28]')).toBeTruthy();
  });
  it('국가가 빈 카드는 파트너 국가로 채운다고 미리 보인다', () => {
    setup({
      cards: [makeCard({ id: 'card-001', title: 'Project Tide 01', productId: 'pid-1001', link: 'vstore/project-tide-01', partner: '', country: '' })],
      partners: [{ name: 'Studio Iris-01', country: 'JP' }],
    });
    expect(screen.getByText('비어 있는 칸만 채웁니다: 파트너, 국가')).toBeTruthy();
  });
});

describe('ReviewDialog 추출 실패·잠금·오류', () => {
  it('추출 결과 옆에 AI 시뮬레이션 배지를 붙인다(성공·실패 모두)', () => {
    setup();
    expect(screen.getByText('추출 신뢰도 90%').querySelector('[data-testid="ai-sim-badge"]')).toBeTruthy();
  });
  it('추출 실패 항목도 AI 시뮬레이션 배지를 붙이고, 종류는 알 수 없음(null)으로 연다', async () => {
    const p = setup({ item: FAILED });
    expect(screen.getByTestId('ai-sim-badge')).toBeTruthy();
    const kind = screen.getByLabelText('종류') as HTMLSelectElement;
    expect(kind.value).toBe('');
    expect(kind.selectedOptions[0].textContent).toBe('알 수 없음');
    expect(initialInput(FAILED).kind).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
    expect(p.onApprove).toHaveBeenCalledWith(expect.objectContaining({ kind: null, title: '' }));
  });
  it('승인 중에는 다시 눌러도 한 번만 보내고 포커스가 남으며, 실패하면 다시 누를 수 있다', async () => {
    let reject!: (e: unknown) => void;
    const onApprove = vi.fn(
      () =>
        new Promise<void>((_, rj) => {
          reject = rj;
        }),
    );
    setup({ onApprove });
    const btn = screen.getByRole('button', { name: '승인하고 반영' });
    act(() => btn.focus());
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(btn);
    await act(async () => reject(new MockApiError('SIMULATED_TIMEOUT', 'lost')));
    expect(screen.getByRole('alert').textContent).toBe('승인하지 못했습니다: 시뮬레이션 타임아웃');
    expect(btn.getAttribute('aria-disabled')).toBeNull();
    expect(document.activeElement).toBe(btn);
    fireEvent.click(btn);
    expect(onApprove).toHaveBeenCalledTimes(2);
  });
  it('입력 칸 오류와 폼 밖 오류가 섞이면 칸 오류와 함께 알림도 보인다', async () => {
    setup({
      onApprove: vi.fn(async () => {
        throw new MockApiError('VALIDATION', 'title:required,feedId:invalid-value');
      }),
    });
    fireEvent.click(screen.getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(screen.getByLabelText('콘텐츠명').getAttribute('aria-invalid')).toBe('true'));
    expect(screen.getByRole('alert').textContent).toBe('승인하지 못했습니다: 입력값 오류');
  });
  it('폼에 없는 키의 입력 오류는 칸에 표시하지 않고 알림으로 보인다', async () => {
    setup({
      onApprove: vi.fn(async () => {
        throw new MockApiError('VALIDATION', 'cardId:invalid-value');
      }),
    });
    fireEvent.click(screen.getByRole('button', { name: '승인하고 반영' }));
    expect((await screen.findByRole('alert')).textContent).toBe('승인하지 못했습니다: 입력값 오류');
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
  });
  it('파트너 국가가 비었거나 다른 파트너의 국가만 있으면 국가 채움을 미리 보이지 않는다', () => {
    setup({
      cards: [makeCard({ id: 'card-001', title: 'Project Tide 01', productId: 'pid-1001', link: 'vstore/project-tide-01', partner: '', country: '' })],
      partners: [
        { name: 'Studio Iris-01', country: '' },
        { name: 'Studio Other-09', country: 'JP' },
      ],
    });
    expect(screen.getByText('비어 있는 칸만 채웁니다: 파트너')).toBeTruthy();
  });
  it('상품 ID 앞뒤 공백은 미리보기 일치에서 빼고 본다', () => {
    setup();
    fireEvent.change(screen.getByLabelText('콘텐츠명'), { target: { value: 'Totally Different 77' } });
    fireEvent.change(screen.getByLabelText('링크'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('상품 ID'), { target: { value: '  pid-1001  ' } });
    expect(screen.getByText("기존 카드 'Project Tide 01' 에 합칩니다(기준: 상품 ID).")).toBeTruthy();
  });
});
