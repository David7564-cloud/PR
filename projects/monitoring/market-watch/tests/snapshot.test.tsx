// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SnapshotView } from '../src/SnapshotView';
import { useMarketActions } from '../src/useMarketActions';
import { createTestStore, renderInShell } from './ui-helpers';

/** 앱처럼 처리 중 가드·중단 표시(useMarketActions)를 화면 밖에서 넘긴다. */
function Snap() {
  return <SnapshotView actions={useMarketActions()} />;
}

afterEach(() => vi.restoreAllMocks());
const EM_DASH = String.fromCharCode(0x2014);
const table = (name: string | RegExp) => screen.findByRole('table', { name });

describe('SnapshotView', () => {
  it('기본: 첫 외부 채널의 최신 수집일 상위 100, 기준값·비교 기준·변동·판정·차트', async () => {
    renderInShell(<Snap />);
    const t = await table('Vela Hub (Demo) 상위 100 · 2026-06-29');
    expect(within(t).getAllByRole('row')).toHaveLength(101);
    expect(screen.getByText('판정 기준: 이름 유사도 0.80 이상 = 취급, 0.60 이상 = 확인 필요, 그 밖 = 미취급')).toBeTruthy();
    expect(screen.getByText('비교 기준: 2026-06-28')).toBeTruthy();
    expect(screen.getByRole('heading', { name: '전일 대비 변동' })).toBeTruthy();
    expect(screen.getByRole('img', { name: /판정별 콘텐츠 수/ })).toBeTruthy();
    expect(within(t).getAllByText('취급').length).toBeGreaterThan(0);
    expect(within(t).getAllByText('미취급').length).toBeGreaterThan(0);
    // 변동이 없거나 비교할 수 없는 행은 em dash 대신 '-'
    expect(t.textContent).not.toContain(EM_DASH);
    expect(within(t).getAllByText('-').length).toBeGreaterThan(0);
  });
  it('채널·수집일을 바꾸면 표와 비교 기준이 바뀐다', async () => {
    renderInShell(<Snap />);
    await table(/상위 100/);
    fireEvent.change(screen.getByLabelText('채널'), { target: { value: 'mkt-3' } });
    await table('Lattice Stream (Demo) 상위 100 · 2026-06-29');
    fireEvent.change(screen.getByLabelText('수집일'), { target: { value: '2026-06-20' } });
    await table('Lattice Stream (Demo) 상위 100 · 2026-06-20');
    expect(screen.getByText('비교 기준: 2026-06-19')).toBeTruthy();
  });
  it('관심 추가는 눌림 상태가 되고 토스트로 알린다', async () => {
    renderInShell(<Snap />);
    const t = await table(/상위 100/);
    const btn = within(t).getAllByRole('button', { name: /^관심: /, pressed: false })[0];
    const name = (btn.getAttribute('aria-label') ?? '').replace('관심: ', '');
    fireEvent.click(btn);
    await waitFor(() => expect(within(t).getByRole('button', { name: `관심: ${name}` }).getAttribute('aria-pressed')).toBe('true'));
    expect(await screen.findByText(`관심 목록에 추가했습니다: ${name}`)).toBeTruthy();
    // 이름(라벨)은 고정이고 상태는 aria-pressed 로만 알린다. 보이는 글자도 같다.
    const pressed = within(t).getByRole('button', { name: `관심: ${name}` });
    expect(pressed.textContent).toBe(btn.textContent);
    expect(pressed.textContent).toBe('관심');
  });
  it('오류 시나리오: 수집이 빠진 날 다음은 이틀 전과 비교하고 카탈로그 지연을 경고한다', async () => {
    renderInShell(<Snap />, 'seed=42&scenario=error');
    await table(/2026-06-29/);
    expect(screen.getByText('우리 채널 카탈로그 동기화가 늦어져 취급 판정이 최신이 아닐 수 있습니다.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('수집일'), { target: { value: '2026-06-28' } });
    await table(/2026-06-28/);
    expect(screen.getByText('비교 기준: 2026-06-26 · 사이 1일 수집 누락')).toBeTruthy();
  });
  it('빈 시나리오: 빈 상태와 비활성 CSV 버튼', async () => {
    renderInShell(<Snap />, 'seed=42&scenario=empty');
    expect(await screen.findByText('수집된 스냅샷이 없습니다')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'CSV 내보내기' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('CSV 내보내기: 파일 이름에 채널·날짜·시드, blob 하나', async () => {
    renderInShell(<Snap />);
    await table(/상위 100/);
    const blobs: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (b: Blob) => {
        blobs.push(b);
        return 'blob:test';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => {} });
    let filename = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      filename = this.download;
    });
    fireEvent.click(screen.getByRole('button', { name: 'CSV 내보내기' }));
    expect(filename).toBe('market-watch-mkt-2-2026-06-29-seed-42.csv');
    expect(blobs).toHaveLength(1);
    expect(blobs[0].size).toBeGreaterThan(1000);
  });
});

describe('SnapshotView 처리 중·오류 회복', () => {
  it('관심 추가 처리 중에는 aria-disabled 이고 다시 눌러도 요청을 한 번만 보낸다', async () => {
    const store = createTestStore();
    renderInShell(<Snap />, 'seed=42', store);
    const t = await table(/상위 100/);
    const btn = within(t).getAllByRole('button', { name: /^관심: /, pressed: false })[0];
    const name = (btn.getAttribute('aria-label') ?? '').replace('관심: ', '');
    const release = store.hold();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(btn);
    release();
    await waitFor(() => expect(within(t).getByRole('button', { name: `관심: ${name}` }).getAttribute('aria-pressed')).toBe('true'));
    expect(await screen.findAllByText(`관심 목록에 추가했습니다: ${name}`)).toHaveLength(1);
    expect(within(t).getByRole('button', { name: `관심: ${name}` }).getAttribute('aria-disabled')).not.toBe('true');
  });
  it('처리 중에 시나리오를 바꾸면(새 API) 늦은 응답은 토스트 없이 버리고 가드를 푼다', async () => {
    const store = createTestStore();
    renderInShell(<Snap />, 'seed=42', store);
    const t = await table(/상위 100/);
    const btn = within(t).getAllByRole('button', { name: /^관심: /, pressed: false })[0];
    const name = (btn.getAttribute('aria-label') ?? '').replace('관심: ', '');
    const release = store.hold();
    fireEvent.click(btn);
    fireEvent.change(screen.getByLabelText('시나리오'), { target: { value: 'error' } });
    release();
    await table(/상위 100/);
    await waitFor(() => expect(screen.getByLabelText('시나리오')).toHaveProperty('value', 'error'));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(`관심 목록에 추가했습니다: ${name}`)).toBeNull();
    expect(screen.queryByText(/^요청이 실패했습니다/)).toBeNull();
    const fresh = await screen.findAllByRole('button', { name: /^관심: / });
    expect(fresh.every((b) => b.getAttribute('aria-disabled') !== 'true')).toBe(true);
  });
  it('다시 읽기에 실패하면 마지막 표를 두고 알림을 보이며, 다시 시도로 회복한다', async () => {
    const store = createTestStore();
    renderInShell(<Snap />, 'seed=42', store);
    await table('Vela Hub (Demo) 상위 100 · 2026-06-29');
    store.fail = true;
    fireEvent.change(screen.getByLabelText('채널'), { target: { value: 'mkt-3' } });
    const banner = await screen.findByTestId('mw-stale');
    expect(banner.getAttribute('role')).toBe('alert');
    expect(screen.getByRole('table', { name: 'Vela Hub (Demo) 상위 100 · 2026-06-29' })).toBeTruthy();
    store.fail = false;
    fireEvent.click(within(banner).getByRole('button', { name: '다시 시도' }));
    await table('Lattice Stream (Demo) 상위 100 · 2026-06-29');
    expect(screen.queryByTestId('mw-stale')).toBeNull();
  });
  it('첫 조회 실패에서 다시 시도로 회복하면 화면으로 포커스를 옮긴다', async () => {
    const store = createTestStore();
    store.fail = true;
    renderInShell(<Snap />, 'seed=42', store);
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    store.fail = false;
    fireEvent.click(retry);
    await table(/상위 100/);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('mw-snapshot')));
  });
});
