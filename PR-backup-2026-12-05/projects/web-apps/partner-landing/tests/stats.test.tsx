// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aggregateStats, type PlState } from '../domain';
import { initialState } from '../generator';
import { STATE_KEY, worldFor } from '../handlers';
import { Stats } from '../src/Stats';
import { usePlActions } from '../src/usePlActions';
import { NOW } from './helpers';
import { captureDownloads, createTestStore, renderInDemo } from './render';

afterEach(() => vi.restoreAllMocks());
const kpi = (id: string) => Number(screen.getByTestId(id).querySelector('dd')?.textContent);

/** 화면은 앱의 실행기(actions)를 받는다. 테스트는 실행기를 함께 두는 하네스로 렌더한다. */
function St() {
  return <Stats actions={usePlActions()} />;
}

describe('유입 통계 화면', () => {
  it('정상: KPI·두 차트·담당자 표, 가상 트래픽 발생으로 방문이 늘어난다', async () => {
    const expected = aggregateStats(initialState(worldFor(42, 'normal'), NOW.toISOString()));
    renderInDemo(<St />);
    await screen.findByTestId('pl-kpi-visits');
    expect(kpi('pl-kpi-visits')).toBe(expected.totals.visits);
    expect(kpi('pl-kpi-applications')).toBe(expected.totals.applications);
    expect(screen.getByRole('img', { name: /일자별 방문/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: /랜딩 언어별 방문/ })).toBeTruthy();
    const table = screen.getByRole('table', { name: '담당자별 유입·전환' });
    expect(within(table).getAllByRole('row')).toHaveLength(1 + expected.byManager.length);
    fireEvent.click(screen.getByRole('button', { name: '가상 트래픽 발생' }));
    expect(await screen.findByText(/가상 방문 \d+건 · 신청 \d+건을 추가했습니다\./)).toBeTruthy();
    await waitFor(() => expect(kpi('pl-kpi-visits')).toBeGreaterThan(expected.totals.visits));
  });
  it('빈 시나리오: 빈 상태, 담당자가 없으면 트래픽 발생을 안내로 막는다', async () => {
    renderInDemo(<St />, 'seed=42&scenario=empty');
    expect(await screen.findByText('방문 기록이 없습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'CSV 내보내기' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '가상 트래픽 발생' }));
    expect(await screen.findByText('먼저 담당자를 등록하세요.')).toBeTruthy();
  });
  it('오류 시나리오: 첫 조회 실패 → 다시 시도하면 표시', async () => {
    renderInDemo(<St />, 'seed=42&scenario=error');
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await screen.findByTestId('pl-kpi-visits')).toBeTruthy();
  });
  it('CSV 내보내기는 Blob 하나', async () => {
    renderInDemo(<St />);
    await screen.findByTestId('pl-kpi-visits');
    const blobs = captureDownloads(() => vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {}));
    fireEvent.click(screen.getByRole('button', { name: 'CSV 내보내기' }));
    expect(blobs).toHaveLength(1);
    expect(blobs[0].size).toBeGreaterThan(200);
  });
});

describe('유입 통계 화면(추가: 처리 중 가드·오류·라벨)', () => {
  it('처리 중에는 트래픽 버튼이 aria-disabled 이고 다시 눌러도 한 묶음만 더한다', async () => {
    const store = createTestStore();
    renderInDemo(<St />, 'seed=42', store);
    await screen.findByTestId('pl-kpi-visits');
    const button = screen.getByRole('button', { name: '가상 트래픽 발생' });
    const release = store.hold();
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('true'));
    expect(button.hasAttribute('disabled')).toBe(false);
    fireEvent.click(button);
    act(() => release());
    await screen.findByText(/가상 방문 \d+건/);
    await waitFor(() => expect(button.getAttribute('aria-disabled')).toBeNull());
    expect((await store.get<PlState>(STATE_KEY))!.seq.traffic).toBe(2);
  });
  it('다시 읽기 실패는 마지막 통계를 둔 채 알림, 첫 조회 실패에서 회복하면 화면으로 포커스', async () => {
    const store = createTestStore();
    renderInDemo(<St />, 'seed=42', store);
    await screen.findByTestId('pl-kpi-visits');
    store.failAfterNextWrite();
    fireEvent.click(screen.getByRole('button', { name: '가상 트래픽 발생' }));
    expect(await screen.findByTestId('pl-stale')).toBeTruthy();
    expect(screen.getByTestId('pl-kpi-visits')).toBeTruthy();
    store.fail = false;
    fireEvent.click(within(screen.getByTestId('pl-stale')).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.queryByTestId('pl-stale')).toBeNull());
  });
  it('첫 조회 실패 → 다시 시도로 회복하면 화면으로 포커스', async () => {
    renderInDemo(<St />, 'seed=42&scenario=error');
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await screen.findByTestId('pl-kpi-visits');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('pl-stats')));
  });
  it('등록되지 않은 코드 행은 삭제한 담당자 코드와 발급한 적 없는 코드를 글자로 구분하고, 언어 차트는 사이트 언어 이름', async () => {
    const store = createTestStore();
    renderInDemo(<St />, 'seed=42', store);
    await screen.findByTestId('pl-kpi-visits');
    const s = (await store.get<PlState>(STATE_KEY))!;
    const extra = (id: string, ref: string) => ({ id, date: s.today, ref, lang: 'ko' as const, origin: 'live' as const });
    await store.set(STATE_KEY, {
      ...s,
      visits: [...s.visits, extra('visit-9001', 'gone-owner-07'), extra('visit-9002', 'typo-code-01')],
      retiredCodes: ['gone-owner-07'],
    });
    fireEvent.click(screen.getByRole('button', { name: '가상 트래픽 발생' }));
    const table = await screen.findByRole('table', { name: '담당자별 유입·전환' });
    await waitFor(() => expect(within(table).getByText('삭제한 담당자의 코드')).toBeTruthy());
    expect(within(table).getByText('발급한 적 없는 코드')).toBeTruthy();
    const chart = screen.getByRole('img', { name: /랜딩 언어별 방문/ });
    expect(chart.textContent).toContain('일본어');
    expect(chart.textContent).not.toContain('日本語');
  });
});
