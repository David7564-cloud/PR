// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { LeadsData } from '../domain';
import { PipelineBar, stepCounts } from '../src/PipelineBar';
import { makeLead, SAMPLE_DRAFT } from './helpers';

const DATA: LeadsData = {
  leads: [
    makeLead({ id: 'cand-001', status: 'collected' }),
    makeLead({ id: 'cand-002' }),
    makeLead({ id: 'cand-003', contact: null }),
    makeLead({ id: 'cand-004', status: 'approved', approvedSeq: 1, draft: SAMPLE_DRAFT }),
    makeLead({ id: 'cand-005', status: 'sent' }),
    makeLead({ id: 'cand-006', status: 'sent', replyChecked: true }),
  ],
  today: '2026-06-30',
  settings: { dryRun: true, dailyCap: 5 },
  sentToday: 2,
  pendingPool: 0,
};

function renderBar(data: LeadsData = DATA, busy = false) {
  const cb = { onStep: vi.fn(), onSettings: vi.fn(), onNextDay: vi.fn() };
  render(
    <I18nProvider>
      <PipelineBar data={data} busy={busy} {...cb} />
    </I18nProvider>,
  );
  return cb;
}
const btn = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('PipelineBar', () => {
  it('단계별 대상 수', () => {
    expect(stepCounts(DATA)).toEqual({ collect: 0, screen: 1, draft: 1, queue: 1, replies: 1, cleanup: 0 });
  });
  it('대상이 없는 단계는 비활성(발송 큐는 예외), 있는 단계는 실행', () => {
    const { onStep } = renderBar({ ...DATA, leads: DATA.leads.filter((l) => l.status !== 'approved') });
    // 대상이 없는 단계도 포커스를 잃지 않게 disabled 대신 aria-disabled(누름 무시). 마지막 항목을 처리한 뒤 포커스가 본문으로 빠지던 문제.
    expect(btn('후보 수집 실행').getAttribute('aria-disabled')).toBe('true');
    expect(btn('반송 정리 실행').getAttribute('aria-disabled')).toBe('true');
    expect(btn('발송 큐 실행').getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(btn('후보 수집 실행'));
    fireEvent.click(btn('반송 정리 실행'));
    expect(onStep).not.toHaveBeenCalled();
    fireEvent.click(btn('제외 매칭 실행'));
    expect(onStep).toHaveBeenCalledWith('screen');
    expect(screen.getByText('발송 대기 0건 · 오늘 2/5')).toBeTruthy();
  });
  it('dry-run 끄기·한도 변경·다음 날, 실제 발송 없음 안내', () => {
    const { onSettings, onNextDay } = renderBar();
    fireEvent.click(screen.getByLabelText(/dry-run/));
    expect(onSettings).toHaveBeenCalledWith({ dryRun: false, dailyCap: 5 });
    fireEvent.change(screen.getByLabelText('일일 발송 한도'), { target: { value: '10' } });
    expect(onSettings).toHaveBeenLastCalledWith({ dryRun: true, dailyCap: 10 });
    fireEvent.click(btn('다음 날로(가상)'));
    expect(onNextDay).toHaveBeenCalled();
    expect(screen.getByTestId('po-today').textContent).toBe('오늘(가상) 2026-06-30 · 발송 2/5');
    expect(screen.getByText(/실제 메일은 보내지 않습니다/)).toBeTruthy();
  });
  it('처리 중: 버튼·설정은 aria-disabled 이고 눌러도 부르지 않는다(포커스는 남음)', () => {
    const { onStep, onSettings, onNextDay } = renderBar(DATA, true);
    const screenBtn = btn('제외 매칭 실행');
    expect(screenBtn.disabled).toBe(false);
    expect(screenBtn.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screenBtn);
    fireEvent.click(screen.getByLabelText(/dry-run/));
    fireEvent.change(screen.getByLabelText('일일 발송 한도'), { target: { value: '10' } });
    fireEvent.click(btn('다음 날로(가상)'));
    expect(onStep).not.toHaveBeenCalled();
    expect(onSettings).not.toHaveBeenCalled();
    expect(onNextDay).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/dry-run/) as HTMLInputElement).checked).toBe(true);
  });
  it('제목은 h2, AI 초안 단계는 AI 시뮬레이션 표시, 발송 설정은 시뮬레이션 표시', () => {
    renderBar();
    expect(screen.getByRole('heading', { level: 2, name: '자동화 파이프라인' })).toBeTruthy();
    expect(screen.getByText('AI 시뮬레이션')).toBeTruthy();
    expect(screen.getAllByText('시뮬레이션')).toHaveLength(2);
  });
  it('마지막 대상을 처리해 단계가 비어도 그 버튼에 포커스가 남는다', () => {
    const cb = { onStep: vi.fn(), onSettings: vi.fn(), onNextDay: vi.fn() };
    const { rerender } = render(
      <I18nProvider>
        <PipelineBar data={DATA} busy={false} {...cb} />
      </I18nProvider>,
    );
    btn('제외 매칭 실행').focus();
    rerender(
      <I18nProvider>
        <PipelineBar data={{ ...DATA, leads: DATA.leads.filter((l) => l.status !== 'collected') }} busy={false} {...cb} />
      </I18nProvider>,
    );
    const screenBtn = btn('제외 매칭 실행');
    expect(screenBtn.disabled).toBe(false);
    expect(document.activeElement).toBe(screenBtn);
  });
});

