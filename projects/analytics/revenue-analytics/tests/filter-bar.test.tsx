// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { DatasetView } from '../domain';
import { FilterBar } from '../src/FilterBar';
import { buildAnalysis, defaultView, RESET_VIEW, useAnalysis, useViewState, type Analysis, type ViewState } from '../src/useFilters';
import { CATALOG, row } from './helpers';

const ROWS = [row('2026-06-01', 'ttl-001', 'ch-dom', 100), row('2026-06-02', 'ttl-002', 'ch-intl', 60)];

function renderBar(view: ViewState = defaultView()) {
  const onChange = vi.fn();
  render(
    <I18nProvider>
      <FilterBar catalog={CATALOG} view={view} analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-30')} asOf="2026-06-30" onChange={onChange} />
    </I18nProvider>,
  );
  return onChange;
}

describe('FilterBar', () => {
  it('분석 조건 영역에 기간·다중 선택 6개·집계 단위·초기화', () => {
    renderBar();
    const bar = screen.getByRole('region', { name: '분석 조건' });
    expect(within(bar).getByRole('group', { name: '기간' })).toBeTruthy();
    for (const name of ['파트너', '콘텐츠', '장르', '국가', '유통 채널', '담당자']) expect(within(bar).getByRole('combobox', { name })).toBeTruthy();
    expect(within(bar).getByRole('group', { name: '집계 단위' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '1개월' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('시작일') as HTMLInputElement).value).toBe('2026-06-01');
  });
  it('프리셋은 기간 키만, 날짜를 바꾸면 custom', () => {
    const onChange = renderBar();
    fireEvent.click(screen.getByRole('button', { name: '1주' }));
    expect(onChange).toHaveBeenLastCalledWith({ range: '1w', from: '', to: '' });
    fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-06-10' } });
    expect(onChange).toHaveBeenLastCalledWith({ range: 'custom', from: '2026-06-10', to: '2026-06-30' });
  });
  it('파트너를 고르면 그 파트너 밖의 콘텐츠 선택을 함께 지운다', () => {
    const onChange = renderBar({ ...defaultView(), contents: ['ttl-001'] });
    fireEvent.click(screen.getByRole('combobox', { name: '파트너' }));
    fireEvent.click(screen.getByRole('option', { name: 'Studio Rook-02' }));
    expect(onChange).toHaveBeenLastCalledWith({ partners: ['ptn-002'], contents: [] });
  });
  it('채널 선택지는 사전 이름, 단위 칩과 초기화', () => {
    const onChange = renderBar();
    fireEvent.click(screen.getByRole('combobox', { name: '유통 채널' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['국내', '해외']);
    fireEvent.click(screen.getByRole('button', { name: '월' }));
    expect(onChange).toHaveBeenLastCalledWith({ unit: 'month' });
    fireEvent.click(screen.getByRole('button', { name: '조건 초기화' }));
    expect(onChange).toHaveBeenLastCalledWith(RESET_VIEW);
  });
});

describe('FilterBar 연결 규칙', () => {
  it('파트너를 고른 상태면 콘텐츠 선택지는 그 파트너의 콘텐츠만', () => {
    renderBar({ ...defaultView(), partners: ['ptn-002'] });
    fireEvent.click(screen.getByRole('combobox', { name: '콘텐츠' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Project Ember 02']);
  });
  it('장르·국가·담당자를 바꿔도 조건 밖의 콘텐츠 선택을 함께 지운다', () => {
    for (const [dim, key] of [['장르', 'genres'], ['국가', 'countries'], ['담당자', 'managers']] as const) {
      const onChange = vi.fn();
      const view = { ...defaultView(), contents: ['ttl-001'] };
      const { unmount } = render(
        <I18nProvider>
          <FilterBar catalog={CATALOG} view={view} analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-30')} asOf="2026-06-30" onChange={onChange} />
        </I18nProvider>,
      );
      fireEvent.click(screen.getByRole('combobox', { name: dim }));
      // 두 번째 선택지 = 두 번째 콘텐츠(ttl-002) 쪽 값(장르 Music · 국가 JP · 담당자 mgr-2)
      fireEvent.click(screen.getAllByRole('option')[1]);
      const expected = { genres: ['Music'], countries: ['JP'], managers: ['mgr-2'] }[key];
      expect(onChange, dim).toHaveBeenLastCalledWith({ [key]: expected, contents: [] });
      unmount();
    }
  });
  it('종료일을 바꾸면 시작일과 함께 custom 기간으로 알린다', () => {
    const onChange = renderBar();
    fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-06-20' } });
    expect(onChange).toHaveBeenLastCalledWith({ range: 'custom', from: '2026-06-01', to: '2026-06-20' });
  });
});

describe('useViewState · useAnalysis', () => {
  const DATA: DatasetView = { catalog: CATALOG, rows: ROWS, asOf: '2026-06-30', latestIngest: null, pendingDays: 0 };
  function Harness() {
    const [view, setView] = useViewState();
    const analysis = useAnalysis(DATA, view);
    if (!analysis) return null;
    return (
      <>
        <FilterBar catalog={CATALOG} view={view} analysis={analysis} asOf="2026-06-30" onChange={setView} />
        <output data-testid="probe">{`${view.channels.join('+')}|${analysis.selection.channels.join('+')}|${analysis.kpis.total}`}</output>
      </>
    );
  }
  it('필터를 바꾸면 주소 상태(view)가 바뀌고, 분석 결과도 새 조건으로 다시 계산된다', () => {
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/demo/revenue-analytics?seed=42']}>
          <Harness />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(screen.getByTestId('probe').textContent).toBe('||160');
    fireEvent.click(screen.getByRole('combobox', { name: '유통 채널' }));
    fireEvent.click(screen.getByRole('option', { name: '국내' }));
    expect(screen.getByTestId('probe').textContent).toBe('ch-dom|ch-dom|100');
  });
  it('탭·기준만 바꾸면 분석 결과를 다시 계산하지 않고 같은 객체를 쓴다', () => {
    const seen: (Analysis | null)[] = [];
    function TabHarness() {
      const [view, setView] = useViewState();
      const analysis = useAnalysis(DATA, view);
      seen.push(analysis);
      return (
        <>
          <button type="button" onClick={() => setView({ tab: 'partners' })}>탭</button>
          <button type="button" onClick={() => setView({ basis: 'content' })}>기준</button>
          <button type="button" onClick={() => setView({ unit: 'month' })}>단위</button>
          <output data-testid="view">{`${view.tab}|${view.basis}|${view.unit}`}</output>
        </>
      );
    }
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/demo/revenue-analytics?seed=42']}>
          <TabHarness />
        </MemoryRouter>
      </I18nProvider>,
    );
    const first = seen[seen.length - 1];
    expect(first).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '탭' }));
    expect(screen.getByTestId('view').textContent).toBe('partners|partner|day');
    expect(seen[seen.length - 1]).toBe(first);
    fireEvent.click(screen.getByRole('button', { name: '기준' }));
    expect(screen.getByTestId('view').textContent).toBe('partners|content|day');
    expect(seen[seen.length - 1]).toBe(first);
    // 분석에 쓰는 값(집계 단위)이 바뀌면 다시 계산한다.
    fireEvent.click(screen.getByRole('button', { name: '단위' }));
    expect(screen.getByTestId('view').textContent).toBe('partners|content|month');
    expect(seen[seen.length - 1]).not.toBe(first);
    expect(seen[seen.length - 1]?.unit).toBe('month');
  });
  it('기간(range)만, 또는 직접 고른 시작일·종료일만 바꿔도 분석 결과를 다시 계산한다', () => {
    const seen: Analysis[] = [];
    function RangeHarness() {
      const [view, setView] = useViewState();
      const analysis = useAnalysis(DATA, view);
      if (analysis) seen.push(analysis);
      return (
        <>
          <button type="button" onClick={() => setView({ range: '1w' })}>기간</button>
          <button type="button" onClick={() => setView({ from: '2026-06-02' })}>시작일</button>
          <button type="button" onClick={() => setView({ to: '2026-06-20' })}>종료일</button>
        </>
      );
    }
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/demo/revenue-analytics?seed=42&range=custom&from=2026-06-01&to=2026-06-30']}>
          <RangeHarness />
        </MemoryRouter>
      </I18nProvider>,
    );
    const last = () => seen[seen.length - 1];
    expect(last().range).toEqual({ from: '2026-06-01', to: '2026-06-30' });
    expect(last().kpis.total).toBe(160);
    // 시작일만 바꾼다(range 는 custom 그대로).
    fireEvent.click(screen.getByRole('button', { name: '시작일' }));
    expect(last().range).toEqual({ from: '2026-06-02', to: '2026-06-30' });
    expect(last().kpis.total).toBe(60);
    // 종료일만 바꾼다.
    fireEvent.click(screen.getByRole('button', { name: '종료일' }));
    expect(last().range).toEqual({ from: '2026-06-02', to: '2026-06-20' });
    // 기간 프리셋만 바꾼다(시작일·종료일 값은 주소에 남아 있다).
    fireEvent.click(screen.getByRole('button', { name: '기간' }));
    expect(last().range).not.toEqual({ from: '2026-06-02', to: '2026-06-20' });
    expect(last().range.to).toBe('2026-06-30');
  });
});
