// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { benefits, metrics } from '@shared/content/impact';
import { ROI_PRESETS } from '@shared/engine/roi-presets';

vi.mock('@app/registry', async () => {
  const { COMPLETE, makeManifest } = await import('../registry/helpers');
  const e = (id: string) => ({ ...makeManifest({ ...COMPLETE, id, route: `/demo/${id}` }), ready: true, sourceDir: 'x', secondaryCategories: [], featured: false, order: 1, lessons: [] });
  return { registry: { entries: [e('a-demo'), e('b-demo')], stats: {} } };
});
const { Impact } = await import('@app/pages/Impact');

describe('Business Impact', () => {
  const page = () =>
    render(
      <I18nProvider>
        <MemoryRouter>
          <Impact />
        </MemoryRouter>
      </I18nProvider>,
    );
  it('섹션 제목: 운영 효과를 포함한 8개', () => {
    page();
    const h2 = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    for (const name of ['요약', '도입 전후 비교', '프로젝트별 지표', '근거 분류', 'ROI Simulator', '측정 방법', '운영 효과', '한계']) expect(h2).toContain(name);
  });
  it('요약 섹션 안 성과 카드는 자체 제목 없이 요약 제목 아래에 바로 놓인다', () => {
    page();
    const h2 = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(h2).not.toContain('숫자로 보는 업무 개선');
    const summary = screen.getByRole('heading', { level: 2, name: '요약' }).closest('section')!;
    expect(summary.querySelector('[data-testid="work-outcomes"]')).not.toBeNull();
  });
  it('운영 효과 섹션은 항목마다 한 줄', () => {
    const { container } = page();
    expect(container.querySelectorAll('#impact-benefits-h ~ ul > li').length).toBe(benefits.length);
    expect(benefits.length).toBe(4);
  });
  it('지표 표는 모든 지표를 싣고 빈칸은 미제공', () => {
    page();
    const table = screen.getByRole('table', { name: '프로젝트별 지표 전체' });
    expect(table.querySelectorAll('tbody tr').length).toBe(metrics.length);
    expect(table.textContent).toContain('미제공');
  });
  it('근거 분류 건수: SIMULATION 은 ROI 프리셋 수, 0건도 표시', () => {
    page();
    expect(screen.getByTestId('tally-SIMULATION').textContent).toContain(String(Object.keys(ROI_PRESETS).length));
    expect(screen.getByTestId('tally-BENCHMARK').textContent).toContain('0');
  });
  it('MEASURED 지표는 모두 측정 방법이 있어 보조 라벨이 없고 방법을 표에 싣는다', () => {
    page();
    expect(screen.queryAllByText('본인 제공 · 측정 방법 미제공')).toHaveLength(0);
    const table = screen.getByRole('table', { name: '프로젝트별 지표 전체' });
    expect(table.textContent).toContain('도입 전 스프레드시트 수작업 집계 시간과 도입 후 대시보드 확인 시간을 본인 업무로 비교');
  });
  it('측정 방법 목록: 측정 안 한 지표에는 원자료 문구를 붙이지 않는다', () => {
    const { container } = page();
    const items = [...container.querySelectorAll('#impact-method-h ~ ul > li')];
    const notMeasured = metrics.filter((m) => m.evidence === 'NOT_MEASURED');
    expect(notMeasured.length).toBeGreaterThan(0);
    for (const m of notMeasured) {
      const li = items.find((x) => x.textContent?.startsWith(`${m.id} `));
      expect(li?.textContent).toContain('측정 안 함');
      expect(li?.textContent).not.toContain('원자료');
    }
    expect(items.find((x) => x.textContent?.startsWith('M01 '))?.textContent).toContain('도입 전 스프레드시트 수작업 집계 시간');
    expect(items.some((x) => x.textContent?.includes('원자료 비공개'))).toBe(false);
  });
  it('ROI 계산기와 프로젝트 상태 표가 있다', () => {
    page();
    expect(screen.getByTestId('roi-base-savedHours')).toBeTruthy();
    expect(screen.getByRole('table', { name: '프로젝트 구현·사용·근거 상태' }).querySelectorAll('tbody tr').length).toBe(2);
  });
});
