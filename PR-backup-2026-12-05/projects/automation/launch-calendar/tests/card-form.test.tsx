// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { Card } from '../domain';
import { CardForm } from '../src/CardForm';
import { makeCard } from './helpers';

function renderForm(initial: Card | null = null) {
  const onSubmit = vi.fn(async () => true);
  const onCancel = vi.fn();
  render(
    <I18nProvider>
      <CardForm initial={initial} today="2026-06-30" managers={['Demo Manager A']} partners={['Studio Iris-01']} onSubmit={onSubmit} onCancel={onCancel} />
    </I18nProvider>,
  );
  return { onSubmit, onCancel };
}

describe('CardForm', () => {
  it('새 카드: 제목에 포커스, 빈 제목 오류, 고치면 검증된 값으로 제출', async () => {
    const { onSubmit } = renderForm();
    const dialog = screen.getByRole('dialog', { name: '새 카드' });
    const title = within(dialog).getByLabelText('제목');
    expect(document.activeElement).toBe(title);
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(within(dialog).getByText('필수 항목입니다.')).toBeTruthy();
    expect(title.getAttribute('aria-invalid')).toBe('true');
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(title, { target: { value: '  Sample Card 01 ' } });
    fireEvent.change(within(dialog).getByLabelText('단계'), { target: { value: 'contract' } });
    fireEvent.change(within(dialog).getByLabelText('콘텐츠 유형'), { target: { value: 'Webtoon' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ title: 'Sample Card 01', partner: '', contentType: 'Webtoon', stage: 'contract', date: '2026-06-30', owner: '', note: '' }),
    );
  });
  it('날짜를 비우면 날짜 필수 오류', () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText('공개(예정)일'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByLabelText('공개(예정)일').getAttribute('aria-invalid')).toBe('true');
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('수정: 기존 값이 채워지고, 취소하면 onCancel', () => {
    const { onCancel } = renderForm(makeCard({ title: 'Alpha Card', contentType: 'Webtoon' }));
    expect(screen.getByRole('dialog', { name: '카드 수정' })).toBeTruthy();
    expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('Alpha Card');
    expect((screen.getByLabelText('콘텐츠 유형') as HTMLSelectElement).value).toBe('Webtoon');
    expect(screen.getByRole('option', { name: '웹툰' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalled();
  });
  it('저장 중에는 aria-disabled 로 표시하고 다시 보내지 않으며, 실패하면 포커스가 저장 버튼에 남는다', async () => {
    let finish!: (v: boolean) => void;
    const onSubmit = vi.fn(() => new Promise<boolean>((r) => (finish = r)));
    render(
      <I18nProvider>
        <CardForm initial={null} today="2026-06-30" managers={[]} partners={[]} onSubmit={onSubmit} onCancel={vi.fn()} />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: 'A' } });
    const save = screen.getByRole('button', { name: '저장' }) as HTMLButtonElement;
    save.focus();
    fireEvent.click(save);
    await waitFor(() => expect(save.getAttribute('aria-disabled')).toBe('true'));
    // disabled 를 쓰면 포커스가 본문으로 빠져 대화상자 밖으로 Tab 이 새므로 쓰지 않는다.
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    finish(false);
    await waitFor(() => expect(save.getAttribute('aria-disabled')).toBe('false'));
    expect(document.activeElement).toBe(save);
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  });
  it('목록에 없는 콘텐츠 유형·담당자는 원래 값 그대로 선택지로 남긴다', () => {
    renderForm(makeCard({ title: 'Alpha Card', contentType: 'Podcast', owner: 'Demo Manager Z' }));
    expect((screen.getByLabelText('콘텐츠 유형') as HTMLSelectElement).value).toBe('Podcast');
    expect(screen.getByRole('option', { name: 'Podcast' })).toBeTruthy();
    expect((screen.getByLabelText('담당자') as HTMLSelectElement).value).toBe('Demo Manager Z');
  });
});
