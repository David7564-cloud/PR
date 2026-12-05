// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { InboxItem } from '../domain';
import { ReviewDialog, type ApproveOutcome } from '../src/ReviewDialog';

const item: InboxItem = {
  id: 'inb-feed-001',
  feedId: 'feed-001',
  date: '2026-06-30',
  source: 'news',
  text: '[가상 뉴스] Studio Iris-01의 신규 콘텐츠 Project Tide 01, 2026-07-10 공개 예정',
  status: 'extracted',
  extraction: { ok: true, title: 'Project Tide 01', date: '2026-07-10', partner: 'Studio Iris-01', confidence: 0.9, signals: ['title', 'partner', 'date', 'schedule-phrase'] },
  duplicates: [],
  inboxDuplicates: [],
};

describe('ReviewDialog', () => {
  it('승인 중에는 다시 보내지 않고 포커스를 지키며, DUPLICATE 면 후보와 확인 체크를 보이고 체크로 포커스를 옮긴다', async () => {
    let finish!: (v: ApproveOutcome) => void;
    const onSubmit = vi.fn((..._args: unknown[]) => new Promise<ApproveOutcome>((r) => (finish = r)));
    render(
      <I18nProvider>
        <ReviewDialog item={item} onSubmit={onSubmit} onCancel={vi.fn()} />
      </I18nProvider>,
    );
    const submit = screen.getByRole('button', { name: '승인하고 반영' }) as HTMLButtonElement;
    submit.focus();
    fireEvent.click(submit);
    await waitFor(() => expect(submit.getAttribute('aria-disabled')).toBe('true'));
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ mode: 'create', cardId: '', title: 'Project Tide 01', date: '2026-07-10', partner: 'Studio Iris-01' }, false);
    finish({ ok: false, duplicates: [{ cardId: 'card-003', title: 'Project Tide 01', date: '2026-07-01', reason: 'same-title' }] });
    const confirm = await screen.findByLabelText('중복 후보가 있지만 새 카드로 등록합니다');
    expect(screen.getByText('중복 후보: Project Tide 01 (2026-07-01)')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(confirm));
    fireEvent.click(confirm);
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'create' }), true);
  });
  it('실패하면 포커스는 대화상자 안(승인 버튼)에 남는다', async () => {
    render(
      <I18nProvider>
        <ReviewDialog item={item} onSubmit={async () => ({ ok: false })} onCancel={vi.fn()} />
      </I18nProvider>,
    );
    const submit = screen.getByRole('button', { name: '승인하고 반영' });
    submit.focus();
    fireEvent.click(submit);
    await waitFor(() => expect(submit.getAttribute('aria-disabled')).toBe('false'));
    expect(document.activeElement).toBe(submit);
  });
});
