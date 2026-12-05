// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import { LC_ID } from '../domain';
import { createLaunchCalendarLLM, registerLaunchCalendar } from '../handlers';
import manifest from '../manifest.json';
import LaunchCalendarDemo from '../src';
import { LaunchCalendarApp } from '../src/LaunchCalendarApp';
import { FAST_API, FAST_LLM, gatedSleep } from './helpers';

function renderDemo(query = 'seed=42', sleep?: () => Promise<void>) {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/launch-calendar?${query}`]}>
        <LaunchCalendarDemo store={createMemoryStore()} apiOptions={sleep ? { ...FAST_API, sleep } : FAST_API} llmOptions={FAST_LLM} syncRetryDelayMs={0} />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const stageOf = (title: string) => screen.getByText(title, { selector: 'h4' }).closest('section')?.getAttribute('data-stage');

afterEach(() => vi.restoreAllMocks());

describe('Launch Calendar 데모', () => {
  it('보드·단계 차트·How it works, 화살표 키로 탭 이동하면 월 캘린더', async () => {
    renderDemo();
    expect((await screen.findAllByTestId('lc-card')).length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: /단계별 카드 수/ })).toBeTruthy();
    expect(screen.getByText('동작 방식 (How it works)')).toBeTruthy();
    const boardTab = screen.getByRole('tab', { name: '단계 보드' });
    boardTab.focus();
    fireEvent.keyDown(boardTab, { key: 'ArrowRight' });
    const calendarTab = screen.getByRole('tab', { name: '월 캘린더' });
    expect(calendarTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(calendarTab);
    expect(await screen.findByRole('heading', { name: '2026년 6월' })).toBeTruthy();
  });
  it('빈 데이터에서 카드 생성(검증)·키보드 단계 이동·이력·삭제', async () => {
    renderDemo('seed=42&scenario=empty');
    expect(await screen.findByText('등록된 카드가 없습니다')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '새 카드' }));
    const form = screen.getByRole('dialog', { name: '새 카드' });
    fireEvent.click(within(form).getByRole('button', { name: '저장' }));
    expect(within(form).getByText('필수 항목입니다.')).toBeTruthy();
    fireEvent.change(within(form).getByLabelText('제목'), { target: { value: 'Sample Card 01' } });
    fireEvent.click(within(form).getByRole('button', { name: '저장' }));
    await screen.findByText('Sample Card 01', { selector: 'h4' });
    expect(stageOf('Sample Card 01')).toBe('discovery');
    // 선택만으로는 옮기지 않고, 이동 버튼으로 반영한다. 옮긴 뒤 포커스는 그 카드의 단계 선택에 있다.
    fireEvent.change(screen.getByLabelText('단계 변경: Sample Card 01'), { target: { value: 'contract' } });
    expect(stageOf('Sample Card 01')).toBe('discovery');
    fireEvent.click(screen.getByRole('button', { name: '이동: Sample Card 01' }));
    await waitFor(() => expect(stageOf('Sample Card 01')).toBe('contract'));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('단계 변경: Sample Card 01')));
    fireEvent.click(screen.getByRole('button', { name: '이력: Sample Card 01' }));
    const history = await screen.findByRole('dialog', { name: '변경 이력 · Sample Card 01' });
    await waitFor(() => expect(within(history).getAllByTestId('lc-history-entry')).toHaveLength(2));
    fireEvent.click(within(history).getByRole('button', { name: '닫기' }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: '삭제: Sample Card 01' }));
    expect(await screen.findByText('등록된 카드가 없습니다')).toBeTruthy();
    // 보드가 비면 탭 패널로 포커스를 옮긴다(본문으로 빠지지 않게).
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('tabpanel'));
  });
  it('단계 이동이 처리 중일 때 시드를 바꾸면 늦은 응답(실패)을 알리지 않는다', async () => {
    const gated = gatedSleep();
    renderDemo('seed=42&scenario=empty', gated.sleep);
    await screen.findByText('등록된 카드가 없습니다');
    fireEvent.click(screen.getByRole('button', { name: '새 카드' }));
    const form = screen.getByRole('dialog', { name: '새 카드' });
    fireEvent.change(within(form).getByLabelText('제목'), { target: { value: 'Sample Card 01' } });
    fireEvent.click(within(form).getByRole('button', { name: '저장' }));
    await screen.findByText('Sample Card 01', { selector: 'h4' });
    fireEvent.change(screen.getByLabelText('단계 변경: Sample Card 01'), { target: { value: 'contract' } });
    gated.hold();
    fireEvent.click(screen.getByRole('button', { name: '이동: Sample Card 01' }));
    await waitFor(() => expect(gated.isHeld()).toBe(true));
    const seed = screen.getByLabelText('시드');
    fireEvent.change(seed, { target: { value: '9' } });
    fireEvent.keyDown(seed, { key: 'Enter' });
    await waitFor(() => expect(screen.getByRole('note').textContent).toContain('seed 9'));
    expect(await screen.findByText('등록된 카드가 없습니다')).toBeTruthy();
    gated.open();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/^요청이 실패했습니다/)).toBeNull();
    expect(screen.queryByText(/^'Sample Card 01' →/)).toBeNull();
  });
  it('삭제 뒤 포커스: 같은 열의 다음 카드, 마지막이면 열 제목', async () => {
    renderDemo('seed=42&scenario=empty');
    await screen.findByText('등록된 카드가 없습니다');
    for (const title of ['Del Card 01', 'Del Card 02', 'Keep Card 03']) {
      fireEvent.click(screen.getByRole('button', { name: '새 카드' }));
      const form = screen.getByRole('dialog', { name: '새 카드' });
      fireEvent.change(within(form).getByLabelText('제목'), { target: { value: title } });
      if (title === 'Keep Card 03') fireEvent.change(within(form).getByLabelText('단계'), { target: { value: 'live' } });
      fireEvent.click(within(form).getByRole('button', { name: '저장' }));
      await screen.findByText(title, { selector: 'h4' });
    }
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: '삭제: Del Card 01' }));
    await waitFor(() => expect(screen.queryByText('Del Card 01', { selector: 'h4' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('단계 변경: Del Card 02')));
    fireEvent.click(screen.getByRole('button', { name: '삭제: Del Card 02' }));
    await waitFor(() => expect(screen.queryByText('Del Card 02', { selector: 'h4' })).toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toBe('lc-col-discovery'));
    expect(document.activeElement?.textContent).toBe('발굴 · 0장');
  });
  it('탭: 선택된 탭만 aria-controls 를 갖고, 패널 안에 h2 가 있다', async () => {
    renderDemo();
    await screen.findAllByTestId('lc-card');
    expect(screen.getByRole('tab', { name: '단계 보드' }).getAttribute('aria-controls')).toBe('lc-panel-board');
    expect(screen.getByRole('tab', { name: '월 캘린더' }).hasAttribute('aria-controls')).toBe(false);
    expect(screen.getByRole('heading', { level: 2, name: '단계 보드' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: /^계약 · \d+장$/ })).toBeTruthy();
  });
  it('수정 중 카드가 이미 지워졌으면(NOT_FOUND) 오류 문구로 알리고 폼을 닫는다', async () => {
    renderDemo('seed=42&scenario=empty');
    await screen.findByText('등록된 카드가 없습니다');
    fireEvent.click(screen.getByRole('button', { name: '새 카드' }));
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('제목'), { target: { value: 'Gone Card 01' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장' }));
    await screen.findByText('Gone Card 01', { selector: 'h4' });
    fireEvent.click(screen.getByRole('button', { name: '수정: Gone Card 01' }));
    const form = screen.getByRole('dialog', { name: '카드 수정' });
    // 폼이 열린 사이에 삭제된 상황: 확인 대화상자를 거쳐 보드에서 지운다.
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: '삭제: Gone Card 01' }));
    await screen.findByText('등록된 카드가 없습니다');
    fireEvent.click(within(form).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('요청이 실패했습니다: 대상을 찾을 수 없음')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('오류 시나리오: 첫 조회 실패 → 다시 시도하면 보드, 포커스는 탭 패널', async () => {
    renderDemo('seed=42&scenario=error');
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect((await screen.findAllByTestId('lc-card')).length).toBeGreaterThan(0);
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('tabpanel'));
  });
  it('다시 읽기에 실패하면 마지막 보드를 그대로 두고 알림을 보인다', async () => {
    const base = createMemoryStore();
    let fail = false;
    const store: KeyValueStore = {
      ...base,
      get: async <T,>(key: string) => {
        if (fail && key === 'state') throw new Error('boom');
        return base.get<T>(key);
      },
    };
    function Refresh() {
      const demo = useDemoWorld();
      return (
        <button type="button" onClick={() => demo.refresh()}>
          refresh-probe
        </button>
      );
    }
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/demo/launch-calendar?seed=42']}>
          <DemoShell demoId={LC_ID} store={store} apiOptions={FAST_API} workflow={manifest.workflow} register={(api, { seed }) => registerLaunchCalendar(api, { llm: createLaunchCalendarLLM(seed, FAST_LLM) })}>
            <LaunchCalendarApp syncRetryDelayMs={0} />
            <Refresh />
          </DemoShell>
        </MemoryRouter>
      </I18nProvider>,
    );
    const count = (await screen.findAllByTestId('lc-card')).length;
    fail = true;
    fireEvent.click(screen.getByText('refresh-probe'));
    expect(await screen.findByText('최신 내용을 불러오지 못해 이전 내용을 보여 줍니다.')).toBeTruthy();
    expect(screen.getAllByTestId('lc-card')).toHaveLength(count);
    fail = false;
    fireEvent.click(within(screen.getByText('최신 내용을 불러오지 못해 이전 내용을 보여 줍니다.').closest('[role=alert]') as HTMLElement).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.queryByText('최신 내용을 불러오지 못해 이전 내용을 보여 줍니다.')).toBeNull());
  });
  it('CSV 내보내기는 blob 하나를 내려받는다', async () => {
    renderDemo();
    await screen.findAllByTestId('lc-card');
    const blobs: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (b: Blob) => {
        blobs.push(b);
        return 'blob:test';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'CSV 내보내기' }));
    expect(blobs).toHaveLength(1);
    expect(blobs[0].size).toBeGreaterThan(100);
  });
});
