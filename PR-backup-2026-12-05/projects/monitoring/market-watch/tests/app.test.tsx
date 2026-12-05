// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import MarketWatchDemo from '../src';
import { FAST_API } from './helpers';
import { createTestStore } from './ui-helpers';

function renderDemo(query = 'seed=42', store: KeyValueStore = createMemoryStore()) {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/market-watch?${query}`]}>
        <MarketWatchDemo store={store} apiOptions={FAST_API} />
      </MemoryRouter>
    </I18nProvider>,
  );
}

describe('Market Watch 데모', () => {
  it('런타임 AI 없음 안내·How it works, 화살표 키로 탭 이동', async () => {
    renderDemo();
    expect(await screen.findByRole('table', { name: /상위 100/ })).toBeTruthy();
    expect(screen.getByText('런타임 AI 기능 없음 · 설계·개발 단계에서 AI를 활용했습니다.')).toBeTruthy();
    expect(screen.getByText('동작 방식 (How it works)')).toBeTruthy();
    const first = screen.getByRole('tab', { name: '랭킹·변동' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    const last = screen.getByRole('tab', { name: '수집·상태' });
    expect(last.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(last);
    expect(await screen.findByTestId('mw-job-rank-collect')).toBeTruthy();
    fireEvent.keyDown(last, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: '랭킹·변동' }).getAttribute('aria-selected')).toBe('true');
  });
  it('툴바 데이터 추가는 관심 후보를 넣고 그 이름으로 알린다', async () => {
    renderDemo();
    await screen.findByRole('table', { name: /상위 100/ });
    fireEvent.click(screen.getByText('데이터 추가'));
    expect(await screen.findByText(/^관심 목록에 추가했습니다: /)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: '관심 목록' }));
    expect(await screen.findByRole('table', { name: '관심 목록 · 기준 2026-06-29' })).toBeTruthy();
  });
  it('빈 시나리오는 빈 상태', async () => {
    renderDemo('seed=42&scenario=empty');
    expect(await screen.findByText('수집된 스냅샷이 없습니다')).toBeTruthy();
  });
});

describe('Market Watch 탭·접근성', () => {
  it('Home·End 로 처음·끝 탭, aria-controls 는 선택된 탭에만, 패널마다 화면 읽기용 h2', async () => {
    renderDemo();
    await screen.findByRole('table', { name: /상위 100/ });
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((x) => x.getAttribute('aria-controls'))).toEqual(['mw-panel-snapshot', null, null]);
    expect(screen.getByRole('heading', { level: 2, name: '랭킹·변동' })).toBeTruthy();
    // 포커스할 내용이 없는 패널도 Tab 으로 닿는다.
    expect(screen.getByRole('tabpanel').getAttribute('tabindex')).toBe('0');
    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: 'End' });
    const last = screen.getByRole('tab', { name: '수집·상태' });
    expect(document.activeElement).toBe(last);
    expect(last.getAttribute('aria-controls')).toBe('mw-panel-automation');
    expect(screen.getByRole('tabpanel').id).toBe('mw-panel-automation');
    expect(screen.getByRole('heading', { level: 2, name: '수집·상태' })).toBeTruthy();
    fireEvent.keyDown(last, { key: 'Home' });
    expect(screen.getByRole('tab', { name: '랭킹·변동' }).getAttribute('aria-selected')).toBe('true');
  });
  it('작업 실행 중에 탭을 옮겼다 돌아와도 실행 버튼은 처리 중이고, 끝나면 풀린다(가드는 앱에 있다)', async () => {
    const store = createTestStore();
    renderDemo('seed=42', store);
    await screen.findByRole('table', { name: /상위 100/ });
    fireEvent.click(screen.getByRole('tab', { name: '수집·상태' }));
    const run = await screen.findByRole('button', { name: '지금 실행: 외부 채널 랭킹 수집' });
    const release = store.hold();
    fireEvent.click(run);
    fireEvent.click(screen.getByRole('tab', { name: '랭킹·변동' }));
    fireEvent.click(screen.getByRole('tab', { name: '수집·상태' }));
    expect(screen.getByTestId('mw-auto-live').textContent).toBe('외부 채널 랭킹 수집 실행 중…');
    release();
    expect(await screen.findByText('외부 채널 랭킹 수집: 성공 (시도 1회)')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /^지금 실행: / }).every((b) => b.getAttribute('aria-disabled') !== 'true')).toBe(true),
    );
  });
});
