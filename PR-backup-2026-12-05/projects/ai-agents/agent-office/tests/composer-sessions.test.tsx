// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { SampleInstruction, SessionSummary } from '../domain';
import { Composer, type ComposerProps } from '../src/Composer';
import { SessionList } from '../src/SessionList';

const SAMPLES: SampleInstruction[] = [
  { key: 'schedule', vars: { title: 'Project Tide 01' } },
  { key: 'nomatch', vars: {} },
];

function renderComposer(over: Partial<ComposerProps> = {}) {
  const inputRef = createRef<HTMLTextAreaElement>();
  const onSend = vi.fn(async () => true);
  render(
    <I18nProvider>
      <Composer samples={SAMPLES} onSend={onSend} blocked={false} continuing={false} inputRef={inputRef} {...over} />
    </I18nProvider>,
  );
  return { onSend, input: screen.getByLabelText('지시 입력') as HTMLTextAreaElement };
}

describe('Composer', () => {
  it('예시 지시를 누르면 입력창을 채우고 포커스한다', () => {
    const { input } = renderComposer();
    fireEvent.click(screen.getByRole('button', { name: /^Project Tide 01 공개 일정이/ }));
    expect(input.value).toBe('Project Tide 01 공개 일정이 밀렸는지 보드에서 확인하고 마감 임박 카드를 정리해 줘');
    expect(document.activeElement).toBe(input);
  });
  it('빈 지시는 보내지 않고 오류를 보인다', () => {
    const { onSend } = renderComposer();
    fireEvent.click(screen.getByRole('button', { name: '보내기' }));
    // 버튼으로 보내도 화면 읽기 프로그램이 오류를 바로 읽도록 alert 로 알린다.
    expect(screen.getByRole('alert').textContent).toBe('지시를 입력하세요.');
    expect(onSend).not.toHaveBeenCalled();
  });
  it('Ctrl+Enter 로 다듬은 지시를 보내고, 성공하면 입력창을 비운다', async () => {
    const { input, onSend } = renderComposer({ continuing: true });
    expect(screen.getByText('이 세션의 이전 대상 프로젝트가 라우팅 점수(세션 맥락)에 반영됩니다.')).toBeTruthy();
    fireEvent.change(input, { target: { value: '  이어서 부탁해  ' } });
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith('이어서 부탁해'));
    await waitFor(() => expect(input.value).toBe(''));
    expect(screen.getByRole('button', { name: '이어서 보내기' })).toBeTruthy();
  });
  it('막혀 있으면 보내기 버튼이 비활성(aria-disabled, 포커스 유지)이고 이유를 보이며, 눌러도 보내지 않는다', () => {
    const { input, onSend } = renderComposer({ blocked: true, continuing: true });
    const button = screen.getByRole('button', { name: '이어서 보내기' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('승인 대기·실행 중인 지시를 먼저 처리하세요.')).toBeTruthy();
    fireEvent.change(input, { target: { value: '이어서 부탁해' } });
    fireEvent.click(button);
    expect(onSend).not.toHaveBeenCalled();
  });
  it('보내는 중에 다시 눌러도 한 번만 보낸다(동기 가드)', async () => {
    let finish: (v: boolean) => void = () => {};
    const onSend = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const { input } = renderComposer({ onSend });
    fireEvent.change(input, { target: { value: '공개 일정' } });
    const button = screen.getByRole('button', { name: '보내기' });
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(onSend).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('button', { name: '처리 중…' }).getAttribute('aria-disabled')).toBe('true'));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '처리 중…' }));
    finish(true);
    await waitFor(() => expect(input.value).toBe(''));
  });
});

describe('SessionList', () => {
  it('세션이 없으면 안내 문구', () => {
    render(
      <I18nProvider>
        <SessionList sessions={[]} selectedId={null} onSelect={vi.fn()} onNew={vi.fn()} />
      </I18nProvider>,
    );
    expect(screen.getByText('아직 세션이 없습니다.')).toBeTruthy();
  });
  it('선택한 세션에 aria-current, 누르면 onSelect, 새 세션은 onNew', () => {
    const sessions: SessionSummary[] = [
      { id: 'ses-002', title: '두 번째 지시', updatedAt: '2026-07-01T09:00:00.000Z', turns: 2, status: 'done' },
      { id: 'ses-001', title: '첫 지시', updatedAt: '2026-07-01T08:00:00.000Z', turns: 1, status: 'planned' },
    ];
    const onSelect = vi.fn();
    const onNew = vi.fn();
    render(
      <I18nProvider>
        <SessionList sessions={sessions} selectedId="ses-001" onSelect={onSelect} onNew={onNew} />
      </I18nProvider>,
    );
    const items = screen.getAllByTestId('ao-session');
    expect(items.map((b) => b.getAttribute('aria-current'))).toEqual([null, 'true']);
    expect(items[0].textContent).toContain('지시 2건 · 완료');
    fireEvent.click(screen.getByRole('button', { name: '세션 열기: 두 번째 지시' }));
    expect(onSelect).toHaveBeenCalledWith('ses-002');
    fireEvent.click(screen.getByRole('button', { name: '새 세션' }));
    expect(onNew).toHaveBeenCalled();
  });
});
