// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { LANDING_CONTENT } from '../content';
import { aggregateStats, type PlState } from '../domain';
import { initialState } from '../generator';
import { STATE_KEY, worldFor } from '../handlers';
import PartnerLandingDemo from '../src';
import { FAST_API, NOW } from './helpers';
import { createTestStore, type TestStore } from './render';

function renderDemo(store: TestStore, query: string) {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/partner-landing?${query}`]}>
        <PartnerLandingDemo store={store} apiOptions={FAST_API} />
      </MemoryRouter>
    </I18nProvider>,
  );
}

function fillAndSubmit() {
  const f = LANDING_CONTENT.ko.form;
  fireEvent.change(screen.getByLabelText(f.company), { target: { value: 'Studio Sample-01' } });
  fireEvent.change(screen.getByLabelText(f.contact), { target: { value: 'Demo Contact 01' } });
  fireEvent.change(screen.getByLabelText(f.email), { target: { value: 'sample.team@example.com' } });
  fireEvent.change(screen.getByLabelText(f.contentType), { target: { value: 'Game' } });
  fireEvent.click(screen.getByLabelText(f.consent));
  fireEvent.click(screen.getByRole('button', { name: f.submit }));
}

describe('방문 기록 중의 세계 변경·신청(UI 검토 반영)', () => {
  it('방문 기록 중에 시드를 바꾸면 이전 세계의 "기록했습니다" 줄이 나오지 않고 새 세계에는 그 방문이 없다', async () => {
    const store = createTestStore();
    const release = store.hold();
    renderDemo(store, 'seed=42&ref=demo-manager-a-01&hl=ko');
    await screen.findByText('방문 기록 중… (코드 demo-manager-a-01)');
    const seed = screen.getByLabelText('시드');
    fireEvent.change(seed, { target: { value: '7' } });
    fireEvent.keyDown(seed, { key: 'Enter' });
    act(() => release());
    await screen.findByText(/seed 7/);
    await screen.findByText(/추천 코드 없이 열었습니다/);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/방문 1건을 기록했습니다/)).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: '유입 통계' }));
    await screen.findByTestId('pl-kpi-visits');
    const s = (await store.get<PlState>(STATE_KEY))!;
    expect(s.seed).toBe(7);
    expect(s.visits.filter((v) => v.origin === 'live')).toEqual([]);
  });
  it('방문을 기록하는 중에 신청해도 그 방문에 이어져 추천 전환으로 집계된다(직접 유입으로 새지 않음)', async () => {
    const baseline = aggregateStats(initialState(worldFor(42, 'normal'), NOW.toISOString()));
    const row = baseline.byManager.find((m) => m.code === 'demo-manager-b-02')!;
    const store = createTestStore();
    const release = store.hold();
    renderDemo(store, 'seed=42&ref=demo-manager-b-02&hl=ko');
    await screen.findByText('방문 기록 중… (코드 demo-manager-b-02)');
    fillAndSubmit();
    act(() => release());
    expect(await screen.findByText(/신청서를 저장했습니다/)).toBeTruthy();
    const s = (await store.get<PlState>(STATE_KEY))!;
    const app = s.applications[s.applications.length - 1];
    expect(app).toMatchObject({ ref: 'demo-manager-b-02', origin: 'live' });
    expect(app.visitId).toMatch(/^visit-\d{4}$/);
    fireEvent.click(screen.getByRole('tab', { name: '유입 통계' }));
    const table = await screen.findByRole('table', { name: '담당자별 유입·전환' });
    await waitFor(() => {
      const r = within(table).getAllByRole('row').find((x) => within(x).queryAllByRole('cell')[0]?.textContent === 'Demo Manager B')!;
      const cells = within(r).getAllByRole('cell');
      expect([Number(cells[2].textContent), Number(cells[3].textContent)]).toEqual([row.visits + 1, row.applications + 1]);
    });
    expect(within(table).queryByText('직접 유입(코드 없음)')).toBeNull();
  });
});
