// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { DEFAULT_FILTERS } from '../domain';
import { Campaigns } from '../src/Campaigns';
import { NewContent } from '../src/NewContent';
import { CATALOG, june, row } from './helpers';

describe('NewContent', () => {
  const ROWS = [...june(3, 30).map((d) => row(d, 'ttl-001', 'mkt-1', 20)), ...june(10, 23).map((d) => row(d, 'ttl-002', 'mkt-1', 30))];
  it('자체 정의 규칙을 화면에 적고, 지수와 구간을 보인다', () => {
    render(
      <I18nProvider>
        <NewContent rows={ROWS} catalog={CATALOG} asOf="2026-06-30" />
      </I18nProvider>,
    );
    const rule = screen.getByTestId('ra-tier-rule');
    expect(within(rule).getByRole('heading', { name: '출발 지수 구간 (이 데모에서 정한 규칙)' })).toBeTruthy();
    expect(rule.textContent).toContain('최근 28일');
    expect(within(rule).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '빠른 출발 지수 3 이상',
      '보통 출발 지수 1 이상 3 미만',
      '느린 출발 지수 1 미만',
      '판정 전 공개 후 14일이 아직 지나지 않음',
    ]);
    const table = screen.getByRole('table', { name: '신규 콘텐츠 (2026-06-30 기준)' });
    const cells = within(table).getAllByRole('row')[1].textContent;
    expect(cells).toContain('Project Ember 02');
    expect(cells).toContain('1.71');
    expect(cells).toContain('보통 출발');
  });
  it('누적 기간을 늘리면 아직 안 지난 콘텐츠는 판정 전', () => {
    render(
      <I18nProvider>
        <NewContent rows={ROWS} catalog={CATALOG} asOf="2026-06-30" />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByLabelText('누적 기간'), { target: { value: '28' } });
    const table = screen.getByRole('table', { name: '신규 콘텐츠 (2026-06-30 기준)' });
    expect(within(table).getAllByRole('row')[1].textContent).toContain('판정 전');
    expect(screen.getByTestId('ra-tier-rule').textContent).toContain('공개 후 28일이 아직 지나지 않음');
  });
});

describe('Campaigns', () => {
  const ROWS = [
    ...june(6, 10).map((d) => row(d, 'ttl-001', 'mkt-1', 100)),
    ...june(11, 15).map((d) => row(d, 'ttl-001', 'mkt-1', 150)),
    ...june(16, 20).map((d) => row(d, 'ttl-001', 'mkt-1', 120)),
  ];
  it('측정 방법·한계, 전후 일평균 표, 선택한 캠페인 막대 차트', () => {
    render(
      <I18nProvider>
        <Campaigns rows={ROWS} catalog={CATALOG} asOf="2026-06-30" filters={DEFAULT_FILTERS} />
      </I18nProvider>,
    );
    const method = screen.getByTestId('ra-campaign-method');
    expect(method.textContent).toContain('상승률 = 캠페인 기간 일평균 ÷ 시작 직전 같은 길이 기간 일평균 − 1');
    expect(method.textContent).toContain('한계:');
    const table = screen.getByRole('table', { name: '프로모션 전후 효과' });
    expect(Array.from(within(table).getAllByRole('row')[1].querySelectorAll('td')).map((td) => td.textContent)).toEqual([
      'Project Tide 01', 'Orbit Channel (Demo)', '할인 쿠폰', '2026-06-11 ~ 2026-06-15 (5일)', '100', '150', '120', '+50.0%', '측정 완료',
    ]);
    const chart = screen.getByRole('img', { name: /Project Tide 01 · 전후 일평균/ });
    expect(chart.querySelectorAll('rect.chart-bar')).toHaveLength(3);
    expect((screen.getByLabelText('차트로 볼 캠페인') as HTMLSelectElement).value).toBe('cmp-001');
  });
  it('필터에 맞는 캠페인이 없으면 빈 상태', () => {
    render(
      <I18nProvider>
        <Campaigns rows={ROWS} catalog={CATALOG} asOf="2026-06-30" filters={{ ...DEFAULT_FILTERS, channel: 'mkt-2' }} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('empty-state').textContent).toContain('조건에 맞는 캠페인이 없습니다');
    expect(screen.queryByRole('img')).toBeNull();
  });
});
