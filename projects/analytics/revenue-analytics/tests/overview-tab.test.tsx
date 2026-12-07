// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/en.json';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { OverviewTab } from '../src/OverviewTab';
import { buildAnalysis, defaultView, type ViewState } from '../src/useFilters';
import { CATALOG, june, row } from './helpers';

const ROWS = june(1, 20).flatMap((d) => [row(d, 'ttl-001', 'ch-dom', d === '2026-06-15' ? 2000 : 100), row(d, 'ttl-002', 'ch-intl', 50)]);
const VIEW: ViewState = { ...defaultView(), range: 'custom', from: '2026-06-01', to: '2026-06-20' };

function renderTab(view: ViewState = VIEW) {
  return render(
    <I18nProvider>
      <OverviewTab analysis={buildAnalysis(ROWS, CATALOG, view, '2026-06-20')} catalog={CATALOG} />
    </I18nProvider>,
  );
}

describe('OverviewTab', () => {
  it('추이 툴팁에 직전 단위 대비와 그 구간 상위 콘텐츠', () => {
    const { container } = renderTab();
    expect(screen.getByTestId('ra-trend').textContent).toContain('금액·구매자 추이 (2026-06-01 ~ 2026-06-20, 일 단위)');
    const plot = container.querySelector('[data-testid="ra-trend"] .chart-plot') as HTMLElement;
    plot.focus();
    fireEvent.keyDown(plot, { key: 'End' });
    const tip = screen.getByTestId('ra-tip-top');
    expect(tip.textContent).toContain('Project Tide 01');
    expect(tip.textContent).toContain('Project Ember 02');
  });
  it('차원에서 2개 이상 고르면 그 차원별 여러 선', () => {
    renderTab({ ...VIEW, contents: ['ttl-001', 'ttl-002'] });
    expect(screen.getByTestId('ra-trend').textContent).toContain('콘텐츠별 금액 추이');
  });
  it('최근 3개월·연도 비교(작년 데이터가 없으면 안내)', () => {
    renderTab();
    expect(screen.getByTestId('ra-months').textContent).toContain('2026-06');
    expect(screen.getByTestId('ra-yoy').textContent).toContain('작년 같은 기간 데이터가 없어');
  });
  it('규칙 기반 인사이트 카드와 집중도', () => {
    renderTab();
    expect(screen.getByTestId('ra-insight-leader').textContent).toContain('Project Tide 01');
    expect(screen.getByTestId('ra-insight-anomaly').textContent).toContain('2026-06-15');
    expect(screen.getByText(/AI 모델을 쓰지 않습니다/)).toBeTruthy();
    expect(screen.getByTestId('ra-concentration').textContent).toContain('HHI');
  });
  it('규칙 문장은 기준값이 이 데모에서 정한 값임을 밝힌다(영문도 같은 뜻)', () => {
    renderTab();
    expect(screen.getByText(/AI 모델을 쓰지 않습니다\. 기준값은 이 데모에서 정한 값입니다\./)).toBeTruthy();
    expect(en.revenueAnalytics.overview.insights.rule).toContain('Thresholds are set for this demo.');
  });
  it('집중도 dl 의 각 항목은 div 로 묶은 dt·dd 한 쌍', () => {
    renderTab();
    const dls = screen.getByTestId('ra-concentration').querySelectorAll('dl');
    expect(dls.length).toBe(2);
    for (const dl of dls) {
      const kids = [...dl.children];
      expect(kids.length).toBeGreaterThan(0);
      for (const k of kids) {
        expect(k.tagName).toBe('DIV');
        expect([...k.children].map((c) => c.tagName)).toEqual(['DT', 'DD']);
      }
    }
  });
  it('툴팁 상위 목록은 그 구간 행만으로 계산한다(누적 아님)', () => {
    const { container } = renderTab();
    const plot = container.querySelector('[data-testid="ra-trend"] .chart-plot') as HTMLElement;
    plot.focus();
    fireEvent.keyDown(plot, { key: 'End' });
    const items = [...screen.getByTestId('ra-tip-top').querySelectorAll('li')].map((li) => li.textContent);
    expect(items).toEqual(['Project Tide 01 100', 'Project Ember 02 50']);
  });
  it('툴팁의 직전 단위 대비 증감률은 바로 앞 구간과 비교한 값', () => {
    const { container } = renderTab();
    const plot = container.querySelector('[data-testid="ra-trend"] .chart-plot') as HTMLElement;
    plot.focus();
    fireEvent.keyDown(plot, { key: 'Home' });
    for (let i = 0; i < 14; i++) fireEvent.keyDown(plot, { key: 'ArrowRight' });
    // 2026-06-15 = 2050, 직전 06-14 = 150 → (2050 - 150) / 150
    expect(screen.getByTestId('ra-tip-top').textContent).toContain('직전 단위 대비 +1266.7%');
    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    // 2026-06-16 = 150, 직전 06-15 = 2050
    expect(screen.getByTestId('ra-tip-top').textContent).toContain('직전 단위 대비 -92.7%');
  });
  it('집중도의 파트너 칸은 파트너 단위로 묶는다', () => {
    const catalog = {
      ...CATALOG,
      contents: [...CATALOG.contents, { id: 'ttl-003', name: 'Project Moss 03', partner: 'Studio Iris-01', partnerId: 'ptn-001', type: 'Game' as const, releaseDate: '2026-04-01' }],
    };
    const rows = [...ROWS, row('2026-06-05', 'ttl-003', 'ch-dom', 80)];
    render(
      <I18nProvider>
        <OverviewTab analysis={buildAnalysis(rows, catalog, VIEW, '2026-06-20')} catalog={catalog} />
      </I18nProvider>,
    );
    const [partners, contents] = [...screen.getByTestId('ra-concentration').querySelectorAll('.ra-conc > div')];
    const countOf = (el: Element) => el.querySelector('dd')?.textContent;
    expect(partners.querySelector('h4')?.textContent).toBe('파트너');
    expect(countOf(partners)).toBe('2');
    expect(countOf(contents)).toBe('3');
  });
  it('차원별 추이는 고른 값마다 선 하나', () => {
    renderTab({ ...VIEW, contents: ['ttl-001', 'ttl-002'] });
    const table = within(screen.getByTestId('ra-trend')).getByRole('table');
    expect(within(table).getAllByRole('columnheader').slice(1).map((h) => h.textContent)).toEqual(['Project Tide 01', 'Project Ember 02']);
  });
});
