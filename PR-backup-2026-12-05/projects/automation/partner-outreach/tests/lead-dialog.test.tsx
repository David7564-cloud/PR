// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { Lead } from '../domain';
import { LeadDialog } from '../src/LeadDialog';
import { makeLead, SAMPLE_DRAFT } from './helpers';

function renderDialog(lead: Lead, over: Partial<Record<'onApprove' | 'onDraft' | 'onSaveDraft', () => Promise<boolean>>> = {}) {
  const cb = {
    onClose: vi.fn(),
    onSaveContact: vi.fn(async () => true),
    onDraft: vi.fn(async () => true),
    onSaveDraft: vi.fn(async () => true),
    onApprove: vi.fn(async () => true),
    onSkip: vi.fn(async () => true),
    ...Object.fromEntries(Object.entries(over).map(([k, f]) => [k, vi.fn(f)])),
  };
  render(
    <I18nProvider>
      <LeadDialog lead={lead} busy={false} {...cb} />
    </I18nProvider>,
  );
  return cb;
}

describe('LeadDialog', () => {
  it('초안 대기: 연락처는 example.com 만 저장', async () => {
    const cb = renderDialog(makeLead());
    const dialog = screen.getByRole('dialog', { name: '후보 상세 · Studio Pebble-33' });
    fireEvent.change(within(dialog).getByLabelText('대표 연락 주소'), { target: { value: 'someone@example.org' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '연락처 저장' }));
    expect(within(dialog).getByText('@example.com 주소만 쓸 수 있습니다.')).toBeTruthy();
    expect(cb.onSaveContact).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('대표 연락 주소'), { target: { value: 'hello@example.com' } });
    fireEvent.change(within(dialog).getByLabelText('메일 언어'), { target: { value: 'zh' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '연락처 저장' }));
    await waitFor(() => expect(cb.onSaveContact).toHaveBeenCalledWith({ email: 'hello@example.com', language: 'zh' }));
  });
  it('주소 무효 후보: 반송된 주소를 그대로 저장하면 칸 옆에 이유를 보이고 보내지 않는다', () => {
    const cb = renderDialog(makeLead({ status: 'invalid', sendAttempts: 1, lastBounce: 'hard', draft: SAMPLE_DRAFT }));
    fireEvent.click(screen.getByRole('button', { name: '연락처 저장' }));
    expect(screen.getByRole('alert').textContent).toBe('반송된 주소와 같습니다. 다른 주소를 입력하세요.');
    expect(cb.onSaveContact).not.toHaveBeenCalled();
  });
  it('초안 대기: 고른 언어로 AI 초안 생성, AI 시뮬레이션 표시', () => {
    const cb = renderDialog(makeLead());
    fireEvent.change(screen.getByLabelText('초안 언어'), { target: { value: 'ja' } });
    fireEvent.click(screen.getByRole('button', { name: 'AI 초안 생성' }));
    expect(cb.onDraft).toHaveBeenCalledWith('ja');
    expect(screen.getByText('AI 시뮬레이션')).toBeTruthy();
  });
  it('초안 작성됨: 수정하면 승인 비활성 → 저장, 빈 제목은 오류', async () => {
    const cb = renderDialog(makeLead({ status: 'drafted', draft: SAMPLE_DRAFT }));
    const subject = screen.getByLabelText('제목') as HTMLInputElement;
    expect(subject.value).toBe('Sample subject');
    const approve = screen.getByRole('button', { name: '승인 (발송 대기열로)' }) as HTMLButtonElement;
    expect(approve.disabled).toBe(false);
    fireEvent.change(subject, { target: { value: 'Edited' } });
    expect(approve.disabled).toBe(true);
    expect(screen.getByText('수정 내용을 먼저 저장하세요.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '수정 저장' }));
    await waitFor(() => expect(cb.onSaveDraft).toHaveBeenCalledWith({ subject: 'Edited', body: 'Sample body' }));
    fireEvent.change(subject, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '수정 저장' }));
    expect(screen.getByText('필수 항목입니다.')).toBeTruthy();
    expect(cb.onSaveDraft).toHaveBeenCalledTimes(1);
  });
  it('승인과 제외(보류) 버튼', () => {
    const cb = renderDialog(makeLead({ status: 'drafted', draft: SAMPLE_DRAFT }));
    fireEvent.click(screen.getByRole('button', { name: '승인 (발송 대기열로)' }));
    expect(cb.onApprove).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '제외(보류)' }));
    expect(cb.onSkip).toHaveBeenCalled();
  });
  it('매칭으로 제외된 후보: 일치 정보만, 편집·생성·제외 버튼 없음', () => {
    renderDialog(makeLead({ status: 'excluded', excludedBy: 'match', match: { partnerName: 'Studio Pebble-33', score: 1, by: 'email' } }));
    expect(screen.getByTestId('po-match').textContent).toBe('기존 파트너 Studio Pebble-33 와 일치해 제외했습니다 (주소 기준, 100%).');
    expect(screen.queryByRole('button', { name: '연락처 저장' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'AI 초안 생성' })).toBeNull();
    expect(screen.queryByRole('button', { name: '제외(보류)' })).toBeNull();
  });
  it('유사 후보 경고와 연락처 없음 안내', () => {
    renderDialog(makeLead({ contact: null, match: { partnerName: 'Studio Pebble-34', score: 0.86, by: 'name' } }));
    expect(screen.getByTestId('po-match').textContent).toBe('기존 파트너 Studio Pebble-34 와 비슷합니다 (이름 기준, 86%). 같은 곳인지 확인한 뒤 진행하세요.');
    expect(screen.getByText('연락 주소가 없어 초안을 만들 수 없습니다.')).toBeTruthy();
  });
  it('승인은 한 번만 보낸다(처리 중에는 aria-disabled, 다시 눌러도 무시)', async () => {
    let release: (v: boolean) => void = () => {};
    const cb = renderDialog(makeLead({ status: 'drafted', draft: SAMPLE_DRAFT }), {
      onApprove: () => new Promise<boolean>((r) => (release = r)),
    });
    const approve = screen.getByRole('button', { name: '승인 (발송 대기열로)' });
    fireEvent.click(approve);
    fireEvent.click(approve);
    expect(cb.onApprove).toHaveBeenCalledTimes(1);
    expect(approve.getAttribute('aria-disabled')).toBe('true');
    release(true);
    await waitFor(() => expect(approve.getAttribute('aria-disabled')).toBeNull());
  });
  it('저장이 실패하면 대화상자와 포커스가 그대로 남는다', async () => {
    const cb = renderDialog(makeLead({ status: 'drafted', draft: SAMPLE_DRAFT }), { onApprove: async () => false });
    const approve = screen.getByRole('button', { name: '승인 (발송 대기열로)' });
    approve.focus();
    fireEvent.click(approve);
    await waitFor(() => expect(cb.onApprove).toHaveBeenCalled());
    await waitFor(() => expect(approve.getAttribute('aria-disabled')).toBeNull());
    expect(document.activeElement).toBe(approve);
    expect(cb.onClose).not.toHaveBeenCalled();
  });
  it('검증 오류는 role=alert 로 알리고 그 칸으로 포커스', () => {
    renderDialog(makeLead());
    const email = screen.getByLabelText('대표 연락 주소');
    fireEvent.change(email, { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: '연락처 저장' }));
    expect(screen.getByRole('alert').textContent).toBe('@example.com 주소만 쓸 수 있습니다.');
    expect(document.activeElement).toBe(email);
  });
  it('사람이 고친 초안을 다시 만들면 확인 후 덮어쓰기로 보낸다', () => {
    const confirm = vi.spyOn(window, 'confirm');
    const cb = renderDialog(makeLead({ status: 'drafted', draft: { ...SAMPLE_DRAFT, edited: true } }));
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: '다시 생성' }));
    expect(confirm).toHaveBeenCalledWith('사람이 고친 초안을 버리고 새로 만들까요?');
    expect(cb.onDraft).not.toHaveBeenCalled();
    confirm.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: '다시 생성' }));
    expect(cb.onDraft).toHaveBeenCalledWith('ko', true);
  });
  it('메일 언어가 바뀐 초안은 다시 만들 때까지 승인할 수 없다', () => {
    renderDialog(makeLead({ status: 'drafted', draft: { ...SAMPLE_DRAFT, stale: true } }));
    expect(screen.getByText('메일 언어가 바뀌었습니다. 새 언어로 초안을 다시 생성해야 승인할 수 있습니다.')).toBeTruthy();
    expect((screen.getByRole('button', { name: '승인 (발송 대기열로)' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('초안 미리보기는 초안 언어(lang), 초안 영역에 AI 시뮬레이션(MockLLM) 안내', () => {
    renderDialog(makeLead({ status: 'drafted', draft: { ...SAMPLE_DRAFT, language: 'ja' } }));
    // lang 은 초안 글(제목·본문 칸)에만. 한국어 라벨·버튼까지 일본어로 읽히지 않게 영역 전체에는 두지 않는다.
    expect(screen.getByTestId('po-draft').getAttribute('lang')).toBeNull();
    expect(screen.getByLabelText('제목').getAttribute('lang')).toBe('ja');
    expect(screen.getByLabelText('본문').getAttribute('lang')).toBe('ja');
    expect(screen.getByRole('button', { name: '수정 저장' }).closest('[lang]:not(html)')).toBeNull();
    expect(screen.getByText(/MockLLM/)).toBeTruthy();
  });
  it('승인으로 버튼이 사라져 포커스가 빠지면 바뀐 상태 칸으로 옮긴다', () => {
    const lead = makeLead({ status: 'drafted', draft: SAMPLE_DRAFT });
    const cb = { onClose: vi.fn(), onSaveContact: vi.fn(async () => true), onDraft: vi.fn(async () => true), onSaveDraft: vi.fn(async () => true), onApprove: vi.fn(async () => true), onSkip: vi.fn(async () => true) };
    const { rerender } = render(
      <I18nProvider>
        <LeadDialog lead={lead} busy={false} {...cb} />
      </I18nProvider>,
    );
    (document.activeElement as HTMLElement | null)?.blur();
    rerender(
      <I18nProvider>
        <LeadDialog lead={{ ...lead, status: 'approved', approvedSeq: 1 }} busy={false} {...cb} />
      </I18nProvider>,
    );
    expect(document.activeElement).toBe(screen.getByTestId('po-dialog-status'));
  });
  it('수정 저장이 성공해 바뀐 내용이 없어져도 저장 버튼에 포커스가 남고(aria-disabled), 다시 눌러도 보내지 않는다', async () => {
    const lead = makeLead({ status: 'drafted', draft: SAMPLE_DRAFT });
    const cb = { onClose: vi.fn(), onSaveContact: vi.fn(async () => true), onDraft: vi.fn(async () => true), onSaveDraft: vi.fn(async () => true), onApprove: vi.fn(async () => true), onSkip: vi.fn(async () => true) };
    const { rerender } = render(
      <I18nProvider>
        <LeadDialog lead={lead} busy={false} {...cb} />
      </I18nProvider>,
    );
    const save = screen.getByRole('button', { name: '수정 저장' }) as HTMLButtonElement;
    expect(save.getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: 'Edited' } });
    expect(save.getAttribute('aria-disabled')).toBeNull();
    save.focus();
    fireEvent.click(save);
    await waitFor(() => expect(cb.onSaveDraft).toHaveBeenCalledTimes(1));
    rerender(
      <I18nProvider>
        <LeadDialog lead={{ ...lead, draft: { ...SAMPLE_DRAFT, subject: 'Edited', edited: true } }} busy={false} {...cb} />
      </I18nProvider>,
    );
    await waitFor(() => expect(save.getAttribute('aria-disabled')).toBe('true'));
    expect(save.disabled).toBe(false);
    expect(document.activeElement).toBe(save);
    fireEvent.click(save);
    expect(cb.onSaveDraft).toHaveBeenCalledTimes(1);
  });
  it('저장하지 않은 수정이 있으면 다시 생성 전에 확인한다', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const cb = renderDialog(makeLead({ status: 'drafted', draft: SAMPLE_DRAFT }));
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: 'Local edit' } });
    fireEvent.click(screen.getByRole('button', { name: '다시 생성' }));
    expect(confirm).toHaveBeenCalledWith('저장하지 않은 수정이 있습니다. 버리고 초안을 새로 만들까요?');
    expect(cb.onDraft).not.toHaveBeenCalled();
    confirm.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: '다시 생성' }));
    expect(cb.onDraft).toHaveBeenCalledWith('ko');
  });
});


afterEach(() => vi.restoreAllMocks());
