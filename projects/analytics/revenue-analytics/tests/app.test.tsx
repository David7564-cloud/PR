// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import { STATE_KEY } from '../domain';
import RevenueAnalyticsDemo from '../src';
import { CSV_HEADER, FAST_API, gatedSleep, NOW } from './helpers';

/** 테스트에서 현재 주소의 ? 뒤를 읽는다. */
function Probe() {
  const { search } = useLocation();
  return <output data-testid="loc">{search}</output>;
}

function renderDemo(query = 'seed=42', sleep?: () => Promise<void>) {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/revenue-analytics?${query}`]}>
        <RevenueAnalyticsDemo store={createMemoryStore()} apiOptions={sleep ? { ...FAST_API, sleep } : FAST_API} now={() => NOW} />
        <Probe />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const asOf = async () => (await screen.findByTestId('ra-asof')).textContent;

describe('Revenue Analytics 데모', () => {
  it('개요(기준일·대기 안내)·How it works, 화살표 키로 파트너·콘텐츠 탭', async () => {
    renderDemo();
    expect(await asOf()).toBe('기준일 2026-06-23');
    expect(screen.getByTestId('ra-pending').textContent).toContain('최근 7일');
    expect(screen.getByText('동작 방식 (How it works)')).toBeTruthy();
    const overview = screen.getByRole('tab', { name: '개요' });
    overview.focus();
    fireEvent.keyDown(overview, { key: 'ArrowRight' });
    const partners = screen.getByRole('tab', { name: '파트너·콘텐츠' });
    expect(partners.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(partners);
    expect(screen.getByTestId('loc').textContent).toContain('tab=partners');
    expect(screen.getByRole('table', { name: '콘텐츠 랭킹 (2026-05-25 ~ 2026-06-23)' })).toBeTruthy();
  });
  it('채널 다중 선택을 바꾸면 KPI 총액과 주소가 바뀐다', async () => {
    renderDemo();
    await asOf();
    const before = screen.getByTestId('ra-kpi-total').textContent;
    fireEvent.click(screen.getByRole('combobox', { name: '유통 채널' }));
    fireEvent.click(screen.getByRole('option', { name: '해외' }));
    await waitFor(() => expect(screen.getByTestId('ra-kpi-total').textContent).not.toBe(before));
    expect(screen.getByTestId('loc').textContent).toContain('channels=ch-intl');
  });
  it('주소의 탭·단위를 읽고, 파이프라인 탭에는 필터 바·KPI 가 없다', async () => {
    renderDemo('seed=42&tab=geo&unit=month');
    await asOf();
    expect(screen.getByRole('tab', { name: '국가·장르' }).getAttribute('aria-selected')).toBe('true');
    expect(within(screen.getByRole('group', { name: '집계 단위' })).getByRole('button', { name: '월' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: '데이터 파이프라인' }));
    expect(screen.queryByTestId('ra-kpi-total')).toBeNull();
    expect(screen.queryByRole('region', { name: '분석 조건' })).toBeNull();
  });
  it('파이프라인에서 한 줄 CSV 를 적재하면 개요의 기준일이 바뀐다', async () => {
    renderDemo();
    await asOf();
    fireEvent.click(screen.getByRole('tab', { name: '데이터 파이프라인' }));
    await screen.findByRole('table', { name: '적재 이력' });
    fireEvent.change(screen.getByLabelText('CSV 파일 선택'), {
      target: { files: [new File([`${CSV_HEADER}\r\n2026-06-24,ttl-001,ch-dom,pm-card,100,5,5,0\r\n`], 'one.csv', { type: 'text/csv' })] },
    });
    const card = await screen.findByTestId('ra-validation');
    fireEvent.click(within(card).getByRole('button', { name: '적재 (1행)' }));
    await screen.findByText('1행을 적재했습니다. 기준일 2026-06-24');
    fireEvent.click(screen.getByRole('tab', { name: '개요' }));
    await waitFor(async () => expect(await asOf()).toBe('기준일 2026-06-24'));
  });
  it('툴바 데이터 추가는 다음 날 하루치를 자동 수집한다', async () => {
    renderDemo();
    await asOf();
    fireEvent.click(screen.getByRole('button', { name: '데이터 추가' }));
    expect(await screen.findByText(/2026-06-24 하루치 \d+행을 자동 수집으로 적재했습니다\./)).toBeTruthy();
    await waitFor(async () => expect(await asOf()).toBe('기준일 2026-06-24'));
  });
  it('오류 시나리오: 첫 조회 실패 → 다시 시도하면 개요와 품질 경고', async () => {
    renderDemo('seed=42&scenario=error');
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await asOf()).toBe('기준일 2026-06-23');
    expect(screen.getByTestId('ra-quality')).toBeTruthy();
  });
  it('빈 데이터 시나리오는 빈 상태', async () => {
    renderDemo('seed=42&scenario=empty');
    expect(await screen.findByText('적재된 매출 데이터가 없습니다')).toBeTruthy();
  });
  it('주간 리포트 탭', async () => {
    renderDemo();
    await asOf();
    fireEvent.click(screen.getByRole('tab', { name: '주간 리포트' }));
    expect(screen.getByRole('heading', { name: '주간 리포트 · 2026-06-17 ~ 2026-06-23' })).toBeTruthy();
  });
  it.each([
    ['신규 콘텐츠', /^신규 콘텐츠 \(/],
    ['프로모션 효과', /^프로모션 전후 효과$/],
  ] as const)('%s 탭: 파트너 필터를 바꾸면 표의 행이 새 조건으로 줄어든다', async (tabName, caption) => {
    renderDemo();
    await asOf();
    fireEvent.click(screen.getByRole('tab', { name: tabName }));
    // 표 행 수(머리글 줄 제외). 조건에 맞는 행이 없어 빈 상태가 되면 0.
    const count = () => {
      const table = screen.queryByRole('table', { name: caption });
      return table ? within(table).getAllByRole('row').length - 1 : 0;
    };
    const before = count();
    expect(before).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole('combobox', { name: '파트너' }));
    // 탭 안의 select 에도 option 이 있으므로 파트너 목록(listbox) 안에서 첫 파트너를 고른다.
    fireEvent.click(within(screen.getByRole('listbox', { name: '파트너' })).getAllByRole('option')[0]);
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toContain('partners='));
    const after = count();
    expect(after).toBeLessThan(before);
  });
});

describe('Revenue Analytics 데모 접근성', () => {
  it('탭: Home·End 키, aria-controls 는 선택된 탭에만, 패널마다 h2', async () => {
    renderDemo();
    await asOf();
    const overview = screen.getByRole('tab', { name: '개요' });
    overview.focus();
    fireEvent.keyDown(overview, { key: 'End' });
    const report = screen.getByRole('tab', { name: '주간 리포트' });
    expect(document.activeElement).toBe(report);
    expect(report.getAttribute('aria-controls')).toBe('ra-panel-report');
    expect(overview.getAttribute('aria-controls')).toBeNull();
    fireEvent.keyDown(report, { key: 'Home' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: '개요' }));
    expect(within(screen.getByRole('tabpanel')).getByRole('heading', { level: 2, name: '개요' })).toBeTruthy();
  });
  it('오류 시나리오: 다시 시도로 회복하면 포커스가 탭 패널로 간다', async () => {
    renderDemo('seed=42&scenario=error');
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await asOf();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('tabpanel')));
  });
});

describe('Revenue Analytics 다시 읽기 실패', () => {
  it('다시 읽기가 실패해도 마지막 데이터를 두고 알림을 보이며, 알림의 다시 시도로 회복한다', async () => {
    const base = createMemoryStore();
    const plan: boolean[] = [];
    const store: KeyValueStore = {
      ...base,
      get: async <T,>(key: string) => {
        if (key === STATE_KEY && plan.shift()) throw new Error('flaky');
        return base.get<T>(key);
      },
    };
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/demo/revenue-analytics?seed=42']}>
          <RevenueAnalyticsDemo store={store} apiOptions={FAST_API} now={() => NOW} />
        </MemoryRouter>
      </I18nProvider>,
    );
    expect(await asOf()).toBe('기준일 2026-06-23');
    // 자동 수집 요청의 읽기는 통과시키고, 뒤따르는 데이터셋 다시 읽기를 실패시킨다.
    plan.push(false, true);
    fireEvent.click(screen.getByRole('button', { name: '데이터 추가' }));
    const banner = await screen.findByTestId('ra-stale');
    expect(banner.textContent).toContain('최신 내용을 불러오지 못해 이전 내용을 보여 줍니다.');
    expect(screen.getByTestId('ra-asof').textContent).toBe('기준일 2026-06-23');
    fireEvent.click(within(banner).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.getByTestId('ra-asof').textContent).toBe('기준일 2026-06-24'));
    expect(screen.queryByTestId('ra-stale')).toBeNull();
  });

  it('업로드가 처리 중일 때 탭을 옮겼다 돌아와도 두 번째 업로드를 함께 돌리지 않는다(처리 중 가드는 탭 전환에도 유지)', async () => {
    const gated = gatedSleep();
    renderDemo('seed=42', gated.sleep);
    await asOf();
    fireEvent.click(screen.getByRole('tab', { name: '데이터 파이프라인' }));
    await screen.findByRole('table', { name: '적재 이력' });
    gated.hold();
    const pick = (name: string) =>
      fireEvent.change(screen.getByLabelText('CSV 파일 선택'), {
        target: { files: [new File([`${CSV_HEADER}\r\n2026-06-24,ttl-001,ch-dom,pm-card,100,5,5,0\r\n`], name, { type: 'text/csv' })] },
      });
    pick('one.csv');
    await waitFor(() => expect(gated.isHeld()).toBe(true));
    fireEvent.click(screen.getByRole('tab', { name: '개요' }));
    fireEvent.click(screen.getByRole('tab', { name: '데이터 파이프라인' }));
    await screen.findByRole('table', { name: '적재 이력' });
    expect(screen.getByTestId('ra-pipeline-live').textContent).toBe('처리 중…');
    pick('second.csv');
    expect(await screen.findByText('앞선 처리가 끝나지 않아 second.csv 를 받지 않았습니다. 끝난 뒤 다시 선택하세요.')).toBeTruthy();
    gated.open();
    expect(await screen.findByRole('heading', { name: '검증 보고서 · one.csv' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: '검증 보고서 · second.csv' })).toBeNull();
  });
});
