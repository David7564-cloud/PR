// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { downloadCsv } from '@shared/demo-kit/csv';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { partnerRanking, ranking } from '../analytics';
import { catalogFrom, initialState } from '../generator';
import { PartnersTab } from '../src/PartnersTab';
import { RankChange } from '../src/RankChange';
import { buildAnalysis, defaultView, type Basis } from '../src/useFilters';
import { worldFor } from '../state';
import { NOW } from './helpers';

vi.mock('@shared/demo-kit/csv', async (importOriginal) => ({ ...(await importOriginal<typeof import('@shared/demo-kit/csv')>()), downloadCsv: vi.fn() }));

const world = worldFor(42, 'normal');
const catalog = catalogFrom(world);
const rows = initialState(world, NOW.toISOString()).rows;
const analysis = buildAnalysis(rows, catalog, defaultView(), '2026-06-23');

function renderTab(basis: Basis = 'partner') {
  const onBasis = vi.fn();
  render(
    <I18nProvider>
      <PartnersTab analysis={analysis} catalog={catalog} seed={42} basis={basis} onBasis={onBasis} />
    </I18nProvider>,
  );
  return onBasis;
}

describe('RankChange', () => {
  it('상승·하락은 기호와 읽기용 문장, 직전 순위가 없으면 신규, 같으면 변동 없음', () => {
    render(
      <I18nProvider>
        <ul>
          <li data-testid="up"><RankChange rank={2} prevRank={5} /></li>
          <li data-testid="down"><RankChange rank={4} prevRank={1} /></li>
          <li data-testid="new"><RankChange rank={3} prevRank={null} /></li>
          <li data-testid="same"><RankChange rank={1} prevRank={1} /></li>
        </ul>
      </I18nProvider>,
    );
    expect(screen.getByTestId('up').textContent).toBe('▲33계단 상승');
    expect(screen.getByTestId('down').textContent).toBe('▼33계단 하락');
    expect(screen.getByTestId('new').textContent).toBe('신규');
    expect(screen.getByTestId('same').textContent).toBe('-변동 없음');
  });
  it('변동이 없으면(0) 오름·내림 색을 붙이지 않는다', () => {
    render(
      <I18nProvider>
        <span data-testid="zero"><RankChange rank={3} prevRank={3} /></span>
      </I18nProvider>,
    );
    const el = screen.getByTestId('zero');
    expect(el.querySelector('.ra-up')).toBeNull();
    expect(el.querySelector('.ra-down')).toBeNull();
  });
  it('상승은 ra-up 과 ▲, 하락은 ra-down 과 ▼', () => {
    render(
      <I18nProvider>
        <span data-testid="up2"><RankChange rank={2} prevRank={5} /></span>
        <span data-testid="down2"><RankChange rank={4} prevRank={1} /></span>
      </I18nProvider>,
    );
    const up = screen.getByTestId('up2');
    const down = screen.getByTestId('down2');
    expect(up.querySelector('.ra-up')?.textContent).toContain('▲3');
    expect(up.querySelector('.ra-down')).toBeNull();
    expect(down.querySelector('.ra-down')?.textContent).toContain('▼3');
    expect(down.querySelector('.ra-up')).toBeNull();
  });
});

describe('PartnersTab', () => {
  it('파트너 기준: 막대·파트너 표·첫 파트너의 상위 콘텐츠', () => {
    renderTab();
    const top = partnerRanking(analysis.selected, catalog, analysis.range.from, analysis.range.to)[0];
    const basis = screen.getByRole('group', { name: '기준' });
    expect(within(basis).getByRole('button', { name: '파트너' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('table', { name: '파트너 랭킹 (2026-05-25 ~ 2026-06-23)' })).toBeTruthy();
    expect(screen.getByTestId('ra-partner-top').textContent).toContain(`${top.name} 상위 콘텐츠`);
  });
  it('콘텐츠 표는 10개씩 쪽을 나누고, 다음 쪽으로 간다', () => {
    renderTab();
    const n = ranking(analysis.selected, catalog.contents, analysis.range.from, analysis.range.to).length;
    expect(n).toBeGreaterThan(10);
    const pages = Math.ceil(n / 10);
    expect(screen.getByTestId('ra-ranking-count').textContent).toContain(`${n}개 콘텐츠`);
    expect(screen.getByText(`1 / ${pages} 쪽`)).toBeTruthy();
    const table = screen.getByRole('table', { name: '콘텐츠 랭킹 (2026-05-25 ~ 2026-06-23)' });
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    fireEvent.click(screen.getByRole('button', { name: '다음 쪽' }));
    expect(screen.getByText(`2 / ${pages} 쪽`)).toBeTruthy();
  });
  it('끝 쪽의 쪽 이동 버튼은 disabled 대신 aria-disabled(포커스 유지)이고 누름을 무시한다', () => {
    renderTab();
    const n = ranking(analysis.selected, catalog.contents, analysis.range.from, analysis.range.to).length;
    const pages = Math.ceil(n / 10);
    const prev = screen.getByRole('button', { name: '이전 쪽' });
    const next = screen.getByRole('button', { name: '다음 쪽' });
    expect(prev.hasAttribute('disabled')).toBe(false);
    expect(prev.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(prev);
    expect(screen.getByText(`1 / ${pages} 쪽`)).toBeTruthy();
    next.focus();
    for (let i = 1; i < pages; i++) fireEvent.click(next);
    expect(screen.getByText(`${pages} / ${pages} 쪽`)).toBeTruthy();
    expect(next.hasAttribute('disabled')).toBe(false);
    expect(next.getAttribute('aria-disabled')).toBe('true');
    expect(prev.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(next);
    expect(screen.getByText(`${pages} / ${pages} 쪽`)).toBeTruthy();
    expect(document.activeElement).toBe(next);
  });
  it('행을 펼치면 그 콘텐츠의 일별 금액 차트', () => {
    renderTab();
    const button = screen.getAllByRole('button', { name: /일별 추이/ })[0];
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByText(/일별 금액 \(2026-05-25 ~ 2026-06-23\)/).length).toBeGreaterThan(0);
  });
  it('막대를 키보드로 고르면 그 파트너의 상위 콘텐츠로 바뀌고, 포커스가 빠져도 유지된다', () => {
    const { container } = render(
      <I18nProvider>
        <PartnersTab analysis={analysis} catalog={catalog} seed={42} basis="partner" onBasis={() => {}} />
      </I18nProvider>,
    );
    const partners = partnerRanking(analysis.selected, catalog, analysis.range.from, analysis.range.to).slice(0, 10);
    const plot = container.querySelector('[data-testid="hbar-scroll"] .chart-plot') as HTMLElement;
    plot.focus();
    fireEvent.keyDown(plot, { key: 'End' });
    const last = partners[partners.length - 1];
    expect(screen.getByTestId('ra-partner-top').textContent).toContain(`${last.name} 상위 콘텐츠`);
    fireEvent.blur(plot);
    expect(screen.getByTestId('ra-partner-top').textContent).toContain(`${last.name} 상위 콘텐츠`);
  });
  it('기준 칩은 onBasis 로 알린다', () => {
    const onBasis = renderTab();
    fireEvent.click(within(screen.getByRole('group', { name: '기준' })).getByRole('button', { name: '콘텐츠' }));
    expect(onBasis).toHaveBeenCalledWith('content');
  });
  it('고른 파트너의 상위 콘텐츠 영역은 바뀔 때 화면 읽기 프로그램에 알린다', () => {
    renderTab();
    expect(screen.getByTestId('ra-partner-top').getAttribute('aria-live')).toBe('polite');
  });
  it('새 열로 정렬하면 큰 값부터(내림차순)이고 첫 쪽으로 돌아간다', () => {
    renderTab();
    const all = ranking(analysis.selected, catalog.contents, analysis.range.from, analysis.range.to);
    const pages = Math.ceil(all.length / 10);
    fireEvent.click(screen.getByRole('button', { name: '다음 쪽' }));
    expect(screen.getByText(`2 / ${pages} 쪽`)).toBeTruthy();
    const table = screen.getByRole('table', { name: '콘텐츠 랭킹 (2026-05-25 ~ 2026-06-23)' });
    fireEvent.click(within(table).getByRole('button', { name: '수량' }));
    expect(screen.getByText(`1 / ${pages} 쪽`)).toBeTruthy();
    const th = within(table).getByRole('button', { name: '수량' }).closest('th') as HTMLElement;
    expect(th.getAttribute('aria-sort')).toBe('descending');
    const maxUnits = Math.max(...all.map((x) => x.units));
    const unitsCol = within(table).getAllByRole('columnheader').indexOf(th);
    const first = within(table).getAllByRole('row')[1].querySelectorAll('td')[unitsCol];
    expect(first.textContent).toBe(maxUnits.toLocaleString('ko-KR'));
  });
  it('랭킹 CSV 는 쪽이 아니라 정렬된 전체 행이고, 수식으로 시작하는 이름은 막는다', () => {
    const all = ranking(analysis.selected, catalog.contents, analysis.range.from, analysis.range.to);
    const lastId = all[all.length - 1].contentId;
    const evil = { ...catalog, contents: catalog.contents.map((c) => (c.id === lastId ? { ...c, name: '=SUM(1)' } : c)) };
    render(
      <I18nProvider>
        <PartnersTab analysis={buildAnalysis(rows, evil, defaultView(), '2026-06-23')} catalog={evil} seed={42} basis="partner" onBasis={() => {}} />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: '랭킹 CSV 내보내기' }));
    const csv = vi.mocked(downloadCsv).mock.calls.at(-1)?.[1] ?? '';
    const lines = csv.split('\r\n').filter((l) => l !== '');
    expect(all.length).toBeGreaterThan(10);
    expect(lines).toHaveLength(all.length + 1);
    expect(lines.some((l) => l.includes(",'=SUM(1),"))).toBe(true);
    expect(lines.some((l) => l.includes(',=SUM(1),'))).toBe(false);
  });
  it('콘텐츠 기준 막대는 콘텐츠만(파트너 막대 없음)', () => {
    renderTab('content');
    const top = ranking(analysis.selected, catalog.contents, analysis.range.from, analysis.range.to).slice(0, 10);
    const chartTable = screen.getByRole('table', { name: '콘텐츠별 금액 상위 (2026-05-25 ~ 2026-06-23)' });
    const labels = within(chartTable).getAllByRole('rowheader').map((h) => h.textContent);
    expect(labels).toEqual(top.map((x) => x.name));
    const partnerNames = new Set(catalog.partners.map((x) => x.name));
    expect(labels.some((l) => partnerNames.has(l ?? ''))).toBe(false);
  });
});
