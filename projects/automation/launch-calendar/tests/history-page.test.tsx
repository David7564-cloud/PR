// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { MockApiError } from '@shared/mock-api/types';
import { API, type BoardData, type HistoryEntry } from '../domain';
import { HistoryPage } from '../src/HistoryPage';
import type { Call } from '../src/call';
import { setup } from './api-helpers';

const page = (call: Call, reloadKey: number) => (
  <I18nProvider>
    <HistoryPage call={call} reloadKey={reloadKey} fields={[]} />
  </I18nProvider>
);

describe('HistoryPage', () => {
  it('전체 이력을 최신부터 보이고 작업·카드 이름으로 거른다', async () => {
    const { call } = setup();
    await call(`PATCH ${API}/cards/card-001`, { note: 'history page memo' });
    const all = await call<HistoryEntry[]>(`GET ${API}/history`);
    render(page(call, 0));
    await waitFor(() => expect(screen.getAllByTestId('lc-history-entry')).toHaveLength(all.length));
    expect(screen.getByText(`${all.length}건`)).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: '카드' })).toBeTruthy();
    expect(screen.getAllByTestId('lc-history-entry')[0].textContent).toContain('history page memo');
    fireEvent.change(screen.getByLabelText('작업'), { target: { value: 'update' } });
    const rows = screen.getAllByTestId('lc-history-entry');
    expect(rows.every((r) => r.getAttribute('data-action') === 'update')).toBe(true);
    expect(rows[0].textContent).toContain('history page memo');
    fireEvent.change(screen.getByLabelText('카드 이름 검색'), { target: { value: 'no such card zz' } });
    expect(screen.getByText('변경 이력이 없습니다')).toBeTruthy();
    expect(screen.getByText('0건')).toBeTruthy();
  });
  it('reloadKey 가 바뀌면 다시 읽는다', async () => {
    const { call } = setup();
    const n = (await call<HistoryEntry[]>(`GET ${API}/history`)).length;
    const view = render(page(call, 0));
    await waitFor(() => expect(screen.getAllByTestId('lc-history-entry')).toHaveLength(n));
    await call(`PATCH ${API}/cards/card-001`, { note: 'reload memo' });
    view.rerender(page(call, 1));
    await waitFor(() => expect(screen.getAllByTestId('lc-history-entry')).toHaveLength(n + 1));
  });
  it('이전 목록이 있을 때 다시 읽기에 실패하면 목록을 두고 알림과 다시 시도를 보이며, 다시 시도가 성공하면 알림을 지운다', async () => {
    const { call } = setup();
    const n = (await call<HistoryEntry[]>(`GET ${API}/history`)).length;
    let fail = false;
    const flaky = (async (...args: Parameters<Call>) => {
      if (fail) throw new MockApiError('SIMULATED_FAILURE', 'down');
      return call(...args);
    }) as Call;
    const view = render(page(flaky, 0));
    await waitFor(() => expect(screen.getAllByTestId('lc-history-entry')).toHaveLength(n));
    expect(screen.queryByRole('alert')).toBeNull();
    fail = true;
    view.rerender(page(flaky, 1));
    expect((await screen.findByRole('alert')).textContent).toContain('최신 내용을 불러오지 못해 이전 내용을 보여 줍니다.');
    expect(screen.getAllByTestId('lc-history-entry')).toHaveLength(n);
    expect(screen.getByText(`${n}건`)).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getAllByTestId('lc-history-entry')).toHaveLength(n);
  });
});

describe('HistoryPage 검색·건수 표시', () => {
  it('카드 이름 검색은 앞뒤 공백을 빼고 대소문자를 가리지 않는다', async () => {
    const { call } = setup();
    const board = await call<BoardData>(`GET ${API}/board`);
    const card = board.cards.find((c) => /[a-z]/.test(c.title))!;
    await call(`PATCH ${API}/cards/${card.id}`, { note: 'case memo' });
    render(page(call, 0));
    await screen.findAllByTestId('lc-history-entry');
    fireEvent.change(screen.getByLabelText('카드 이름 검색'), { target: { value: `  ${card.title.toUpperCase()}  ` } });
    const rows = screen.getAllByTestId('lc-history-entry');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].textContent).toContain('case memo');
  });
  it('불러오는 중이거나 불러오지 못했으면 0건을 보이지 않는다', async () => {
    const pending = (() => new Promise<never>(() => {})) as unknown as Call;
    const view = render(page(pending, 0));
    expect(screen.queryByText('0건')).toBeNull();
    view.unmount();
    const failing = (async () => {
      throw new MockApiError('SIMULATED_FAILURE', 'down');
    }) as unknown as Call;
    render(page(failing, 0));
    await screen.findByRole('button', { name: /다시 시도/ });
    expect(screen.queryByText('0건')).toBeNull();
  });
});
