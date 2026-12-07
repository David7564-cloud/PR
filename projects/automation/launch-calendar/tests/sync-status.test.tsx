// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { MockApiError } from '@shared/mock-api/types';
import type { Scenario } from '@synthetic/scenarios';
import { API, JOB_IDS, type BoardData } from '../domain';
import type { Call } from '../src/call';
import { isOverdue, SyncStatusPage } from '../src/SyncStatusPage';
import { setup } from './api-helpers';

async function renderPage(scenario: Scenario = 'normal', wrap: (call: Call) => Call = (c) => c) {
  const { call: raw } = setup(scenario);
  const call = wrap(raw);
  // 오류 시나리오의 첫 보드 조회 실패는 이 페이지와 상관없으므로 한 번 흘려보낸다.
  const board = await raw<BoardData>(`GET ${API}/board`).catch(() => raw<BoardData>(`GET ${API}/board`));
  const notify = vi.fn();
  const onCardsChanged = vi.fn();
  render(
    <I18nProvider>
      <SyncStatusPage call={call} worldKey={1} cards={board.cards} fields={board.fields} notify={notify} onCardsChanged={onCardsChanged} />
    </I18nProvider>,
  );
  await screen.findAllByTestId('lc-job');
  return { notify, onCardsChanged };
}
const jobRow = (id: string) => screen.getAllByTestId('lc-job').find((r) => r.getAttribute('data-job-id') === id)!;
const overdueIds = () => screen.getAllByTestId('lc-job').filter((r) => within(r).queryByText('지연')).map((r) => r.getAttribute('data-job-id'));

describe('SyncStatusPage', () => {
  it('잡 5개를 정한 순서로 보이고, 처음 수신함은 비어 있다', async () => {
    await renderPage();
    const rows = screen.getAllByTestId('lc-job');
    expect(rows.map((r) => r.getAttribute('data-job-id'))).toEqual([...JOB_IDS]);
    expect(rows.map((r) => r.getAttribute('data-health'))).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['스토어 목록 수집', '뉴스 수집', '회의록 수집', '중복 병합 점검', '할 일 요약']);
    expect(await screen.findByText('수신함이 비었습니다. 위의 원천 잡을 실행하면 소식이 들어옵니다.')).toBeTruthy();
    expect(screen.getByText('아직 가져오지 않은 소식: 스토어 목록 8건 · 뉴스 8건 · 회의록 8건')).toBeTruthy();
  });
  it('오류 시나리오: 실패 잡은 연속 실패 배지, 멈춘 잡은 멈춤 배지, 실행하면 실패가 하나 늘어난다', async () => {
    const { notify } = await renderPage('error');
    expect(jobRow('news-feed').getAttribute('data-health')).toBe('failing');
    expect(within(jobRow('news-feed')).getByText('연속 실패 2회')).toBeTruthy();
    expect(jobRow('meeting-feed').getAttribute('data-health')).toBe('stalled');
    expect(within(jobRow('meeting-feed')).getByText('멈춤')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 뉴스 수집' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('뉴스 수집 실행: 실패(시뮬레이션 타임아웃), 시도 3회', 'error'));
    await waitFor(() => expect(within(jobRow('news-feed')).getByText('연속 실패 3회')).toBeTruthy());
    // 잡 자체의 실패는 기록으로 남고, 화면은 다시 시도를 띄우지 않는다.
    expect(screen.queryByRole('button', { name: /^다시 시도/ })).toBeNull();
  });
  it('isOverdue: 다음 실행이 가상 시계보다 앞일 때만 지연', () => {
    const clock = '2026-06-30T09:00:00.000Z';
    expect(isOverdue({ nextAt: '2026-06-30T08:59:00.000Z' }, clock)).toBe(true);
    expect(isOverdue({ nextAt: clock }, clock)).toBe(false);
    expect(isOverdue({ nextAt: '2026-06-30T09:01:00.000Z' }, clock)).toBe(false);
  });
  it('수동 실행 한 번(+1분)으로 다른 잡이 지연되지 않는다', async () => {
    // 처음 기록을 잡마다 엇갈려 두었다(2026-12-07 결정). 옛 기대값은 다른 잡 4개가 모두 지연이었다.
    const { notify } = await renderPage();
    expect(overdueIds()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 할 일 요약' }));
    await waitFor(() => expect(notify).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText(/가상 시계 .*09:01/)).toBeTruthy());
    expect(overdueIds()).toEqual([]);
  });
  it('오류 시나리오의 멈춘 잡은 처음부터 지연이다', async () => {
    await renderPage('error');
    expect(overdueIds()).toEqual(['meeting-feed']);
  });
  it('실행 요청이 라우터에서 끊기면 다시 시도를 보이고, 다시 시도하면 실행된다', async () => {
    let dropped = 0;
    const { notify } = await renderPage('normal', (call) =>
      (async (spec: string, body?: unknown) => {
        if (spec.endsWith('/run') && dropped === 0) {
          dropped += 1;
          throw new MockApiError('SIMULATED_TIMEOUT', 'dropped');
        }
        return call(spec, body);
      }) as Call,
    );
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('스토어 목록 수집 실행 요청이 전달되지 않았습니다(시뮬레이션 타임아웃)');
    expect(notify).not.toHaveBeenCalled();
    fireEvent.click(within(alert).getByRole('button', { name: '다시 시도: 스토어 목록 수집' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('스토어 목록 수집 실행: 성공, 소식 5건 가져옴', 'success'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('원천 잡 실행 → 모두 추출 → 검토·승인까지 이어진다', async () => {
    const { notify, onCardsChanged } = await renderPage();
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('스토어 목록 수집 실행: 성공, 소식 5건 가져옴', 'success'));
    await waitFor(() => expect(screen.getAllByTestId('lc-inbox-item')).toHaveLength(5));
    fireEvent.click(screen.getByRole('button', { name: '새 항목 모두 추출' }));
    await waitFor(() => expect(screen.getAllByTestId('lc-inbox-item').every((x) => x.getAttribute('data-status') !== 'new')).toBe(true));
    const item = screen.getAllByTestId('lc-inbox-item').find((x) => x.getAttribute('data-status') === 'extracted');
    expect(item).toBeTruthy();
    fireEvent.click(within(item!).getByRole('button', { name: '검토·승인' }));
    const dialog = await screen.findByRole('dialog', { name: '소식 검토' });
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(onCardsChanged).toHaveBeenCalled());
    expect(notify).toHaveBeenCalledWith('승인해 카드에 반영했습니다.', 'success');
    await waitFor(() => expect(screen.getAllByTestId('lc-inbox-item').some((x) => x.getAttribute('data-status') === 'approved')).toBe(true));
  });
});

describe('SyncStatusPage 실행·포커스', () => {
  /** 실행 요청 하나를 붙잡는 call. release() 로 보낸다. */
  function gateRuns(raw: Call) {
    let release = () => {};
    let gate: Promise<void> = Promise.resolve();
    let runs = 0;
    const call = (async (spec: string, body?: unknown) => {
      if (spec.endsWith('/run')) {
        runs += 1;
        await gate;
      }
      return raw(spec, body);
    }) as Call;
    return {
      call,
      hold: () => {
        gate = new Promise<void>((r) => (release = r));
      },
      release: () => release(),
      runs: () => runs,
    };
  }

  it('실행 도중 worldKey 가 바뀌면 실행 버튼이 풀리고, 이전 세계의 응답은 알리지 않는다', async () => {
    const { call: raw } = setup();
    const g = gateRuns(raw);
    g.hold();
    const board = await raw<BoardData>(`GET ${API}/board`);
    const notify = vi.fn();
    const ui = (k: number) => (
      <I18nProvider>
        <SyncStatusPage call={g.call} worldKey={k} cards={board.cards} fields={board.fields} notify={notify} onCardsChanged={vi.fn()} />
      </I18nProvider>
    );
    const view = render(ui(1));
    await screen.findAllByTestId('lc-job');
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 할 일 요약' }));
    expect(screen.getByRole('button', { name: '지금 실행: 할 일 요약' }).getAttribute('aria-busy')).toBe('true');
    view.rerender(ui(2));
    await act(async () => {
      g.release();
      await new Promise((r) => setTimeout(r, 20));
    });
    const btns = screen.getAllByRole('button', { name: /^지금 실행/ });
    expect(btns.map((b) => b.getAttribute('aria-disabled'))).toEqual([null, null, null, null, null]);
    expect(btns.map((b) => b.textContent)).toEqual(['지금 실행', '지금 실행', '지금 실행', '지금 실행', '지금 실행']);
    expect(notify).not.toHaveBeenCalled();
  });
  it('reloadKey 가 바뀌면 다시 읽지만 진행 중인 실행은 그대로 끝까지 알린다', async () => {
    const { call: raw } = setup();
    const g = gateRuns(raw);
    g.hold();
    const board = await raw<BoardData>(`GET ${API}/board`);
    const notify = vi.fn();
    const ui = (k: number) => (
      <I18nProvider>
        <SyncStatusPage call={g.call} worldKey={1} reloadKey={k} cards={board.cards} fields={board.fields} notify={notify} onCardsChanged={vi.fn()} />
      </I18nProvider>
    );
    const view = render(ui(1));
    await screen.findAllByTestId('lc-job');
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }));
    await raw(`POST ${API}/jobs/todo-digest/run`);
    view.rerender(ui(2));
    await waitFor(() => expect(within(jobRow('todo-digest')).getAllByText(/09:01/).length).toBeGreaterThan(0));
    expect(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }).getAttribute('aria-busy')).toBe('true');
    expect(screen.getByTestId('lc-run-status').textContent).toBe('실행 중: 스토어 목록 수집');
    g.release();
    await waitFor(() => expect(notify).toHaveBeenCalledWith('스토어 목록 수집 실행: 성공, 소식 5건 가져옴', 'success'));
    await waitFor(() => expect(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }).getAttribute('aria-busy')).toBeNull());
    expect(screen.getByTestId('lc-run-status').textContent).toBe('');
  });
  it('실행 중에는 다른 실행 버튼과 같은 버튼을 눌러도 요청이 가지 않고, 누른 버튼의 포커스는 남는다', async () => {
    const g = { current: null as ReturnType<typeof gateRuns> | null };
    await renderPage('normal', (raw) => {
      g.current = gateRuns(raw);
      g.current.hold();
      return g.current.call;
    });
    const store = screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' });
    act(() => store.focus());
    fireEvent.click(store);
    fireEvent.click(store);
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 뉴스 수집' }));
    expect(g.current!.runs()).toBe(1);
    expect(screen.getAllByRole('button', { name: /^지금 실행/ }).every((b) => b.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(document.activeElement).toBe(store);
    g.current!.release();
    await waitFor(() => expect(store.getAttribute('aria-disabled')).toBeNull());
    expect(document.activeElement).toBe(store);
  });
  it('다시 시도는 진행 중 다시 눌러도 한 번만 보내고, 성공하면 그 잡의 실행 버튼으로 포커스를 옮긴다', async () => {
    let dropped = 0;
    const g = { current: null as ReturnType<typeof gateRuns> | null };
    const { notify } = await renderPage('normal', (raw) => {
      g.current = gateRuns(raw);
      return (async (spec: string, body?: unknown) => {
        if (spec.endsWith('/run') && dropped === 0) {
          dropped += 1;
          throw new MockApiError('SIMULATED_TIMEOUT', 'dropped');
        }
        return g.current!.call(spec, body);
      }) as Call;
    });
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }));
    const alert = await screen.findByRole('alert');
    const retry = within(alert).getByRole('button', { name: '다시 시도: 스토어 목록 수집' });
    g.current!.hold();
    act(() => retry.focus());
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(retry.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(retry);
    expect(g.current!.runs()).toBe(1);
    g.current!.release();
    await waitFor(() => expect(notify).toHaveBeenCalledWith('스토어 목록 수집 실행: 성공, 소식 5건 가져옴', 'success'));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }));
  });
  it('라우터 끊김이 아닌 실행 오류는 토스트로만 알리고 다시 시도를 보이지 않는다', async () => {
    const { notify } = await renderPage('normal', (call) =>
      (async (spec: string, body?: unknown) => {
        if (spec.endsWith('/run')) throw new MockApiError('INVALID_STATE', 'busy');
        return call(spec, body);
      }) as Call,
    );
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('요청이 실패했습니다: 처리할 수 없는 상태', 'error'));
    expect(screen.queryByRole('button', { name: /^다시 시도/ })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('실행 응답의 잡 목록을 바로 보이고, 뒤이은 다시 읽기가 실패하면 이전 내용 알림을 띄운다', async () => {
    let failReads = false;
    await renderPage('normal', (call) =>
      (async (spec: string, body?: unknown) => {
        if (failReads && spec.startsWith('GET')) throw new MockApiError('SIMULATED_FAILURE', 'down');
        const res = await call(spec, body);
        if (spec.endsWith('/run')) failReads = true;
        return res;
      }) as Call,
    );
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 할 일 요약' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('최신 내용을 불러오지 못해 이전 내용을 보여 줍니다.'));
    expect(within(jobRow('todo-digest')).getAllByText(/09:01/).length).toBeGreaterThan(0);
    expect(screen.getByText(/가상 시계 .*09:01/)).toBeTruthy();
  });
  it('추출·반려가 실패해도 수신함을 다시 읽는다', async () => {
    let failNext = false;
    const { notify } = await renderPage('normal', (call) =>
      (async (spec: string, body?: unknown) => {
        if (failNext && /\/(extract|reject)$/.test(spec)) {
          failNext = false;
          // 요청은 처리됐지만 응답이 끊긴 상황: 다시 읽어야 바뀐 상태가 보인다.
          await call(spec, body);
          throw new MockApiError('SIMULATED_TIMEOUT', 'lost');
        }
        return call(spec, body);
      }) as Call,
    );
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }));
    await waitFor(() => expect(screen.getAllByTestId('lc-inbox-item')).toHaveLength(5));
    const first = screen.getAllByTestId('lc-inbox-item')[0];
    const firstId = first.getAttribute('data-item-id');
    failNext = true;
    fireEvent.click(within(first).getByRole('button', { name: '반려' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('요청이 실패했습니다: 시뮬레이션 타임아웃', 'error'));
    await waitFor(() => expect(screen.getAllByTestId('lc-inbox-item').find((x) => x.getAttribute('data-item-id') === firstId)?.getAttribute('data-status')).toBe('rejected'));
  });
  it('승인이 실패하면 수신함을 다시 읽는다', async () => {
    let failApprove = false;
    let inboxReads = 0;
    await renderPage('normal', (call) =>
      (async (spec: string, body?: unknown) => {
        if (spec === `GET ${API}/inbox`) inboxReads += 1;
        if (failApprove && spec.endsWith('/approve')) throw new MockApiError('INVALID_STATE', 'done');
        return call(spec, body);
      }) as Call,
    );
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }));
    await waitFor(() => expect(screen.getAllByTestId('lc-inbox-item')).toHaveLength(5));
    const first = screen.getAllByTestId('lc-inbox-item')[0];
    fireEvent.click(within(first).getByRole('button', { name: '추출' }));
    await waitFor(() => expect(within(screen.getAllByTestId('lc-inbox-item')[0]).queryByRole('button', { name: '검토·승인' })).toBeTruthy());
    failApprove = true;
    fireEvent.click(within(screen.getAllByTestId('lc-inbox-item')[0]).getByRole('button', { name: '검토·승인' }));
    const dialog = await screen.findByRole('dialog');
    const before = inboxReads;
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toBe('승인하지 못했습니다: 처리할 수 없는 상태'));
    await waitFor(() => expect(inboxReads).toBe(before + 1));
  });
  it('반려·추출·승인 뒤 포커스가 문서 본문으로 빠지지 않는다', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 스토어 목록 수집' }));
    await waitFor(() => expect(screen.getAllByTestId('lc-inbox-item')).toHaveLength(5));
    const statusCount = (s: string) => screen.getAllByTestId('lc-inbox-item').filter((x) => x.getAttribute('data-status') === s).length;
    const rej = within(screen.getAllByTestId('lc-inbox-item')[0]).getByRole('button', { name: '반려' });
    act(() => rej.focus());
    fireEvent.click(rej);
    await waitFor(() => expect(statusCount('rejected')).toBe(1));
    await waitFor(() => expect(document.activeElement?.getAttribute('data-action')).toBe('extract'));
    const ex = document.activeElement as HTMLElement;
    const exId = ex.closest('[data-item-id]')!.getAttribute('data-item-id');
    fireEvent.click(ex);
    await waitFor(() => expect(statusCount('new')).toBe(3));
    // 추출한 항목의 다음 처리 버튼(검토·승인)
    await waitFor(() => expect(document.activeElement?.getAttribute('data-action')).toBe('review'));
    expect(document.activeElement?.closest('[data-item-id]')?.getAttribute('data-item-id')).toBe(exId);
    fireEvent.click(document.activeElement as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(statusCount('approved')).toBe(1));
    await waitFor(() => expect(document.activeElement?.getAttribute('data-action')).toBe('extract'));
    expect(document.activeElement?.isConnected).toBe(true);
  });
});
