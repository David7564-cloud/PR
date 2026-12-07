// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { AutomationView } from '../src/AutomationView';
import { useMarketActions } from '../src/useMarketActions';
import { createTestStore, renderInShell } from './ui-helpers';

/** 앱처럼 처리 중 가드·진행 알림(useMarketActions)을 화면 밖에 둔다. 숨기기 버튼은 탭 전환(화면 언마운트)을 흉내 낸다. */
function Auto() {
  const actions = useMarketActions();
  const [shown, setShown] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setShown((v) => !v)}>
        toggle-view
      </button>
      {shown && <AutomationView actions={actions} />}
    </>
  );
}

const EM_DASH = String.fromCharCode(0x2014);
const card = (jobId: string) => screen.getByTestId(`mw-job-${jobId}`);
const runCollect = () => fireEvent.click(screen.getByRole('button', { name: '지금 실행: 외부 채널 랭킹 수집' }));

describe('AutomationView', () => {
  it('정상: 세 작업 상태, 수집 실행 → 오늘 리포트 미리보기(발송 시뮬레이션) → 이력 맨 위', async () => {
    renderInShell(<Auto />);
    expect((await screen.findByTestId('mw-job-rank-collect')).textContent).toContain('정상');
    expect(card('rank-collect').textContent).toContain('마지막 성공 2026-06-29 08:00');
    expect(screen.getByText('가상 시각 2026-06-30 08:00')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('mw-mail').textContent).toContain('[일일 리포트] 외부 채널 랭킹 변동 · 2026-06-29'));
    runCollect();
    expect(await screen.findByText('외부 채널 랭킹 수집: 성공 (시도 1회)')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('mw-mail').textContent).toContain('· 2026-06-30'));
    expect(screen.getByTestId('mw-mail').textContent).toContain('market-team@example.com');
    expect(screen.getByText('발송 시뮬레이션 · 실제로 보내지 않습니다')).toBeTruthy();
    const history = screen.getByRole('table', { name: '실행 이력 (회차 누락 포함)' });
    expect(within(history).getAllByRole('row')[1].textContent).toContain('2026-06-30');
  });
  it('오류: 카탈로그 지연 경고·회차 누락, 첫 수집은 전 시도 실패, 다시 실행하면 재시도로 성공', async () => {
    renderInShell(<Auto />, 'seed=42&scenario=error');
    const catalog = await screen.findByTestId('mw-job-catalog-sync');
    expect(catalog.textContent).toContain('지연 경고');
    expect(catalog.textContent).toContain('연속 실패 3회');
    expect(catalog.textContent).toContain('마지막 성공 뒤 96시간이 지났습니다(기준 36시간).');
    const history = screen.getByRole('table', { name: '실행 이력 (회차 누락 포함)' });
    expect(within(history).getAllByText('회차 누락').length).toBeGreaterThan(0);
    // 시도·오류가 없는 칸은 em dash 대신 '-'
    expect(history.textContent).not.toContain(EM_DASH);
    expect(within(history).getAllByText('-').length).toBeGreaterThan(0);
    runCollect();
    expect(await screen.findByText('외부 채널 랭킹 수집: 실패 (시도 3회) · 수집 대상 응답 없음(시뮬레이션) · 다시 실행하세요')).toBeTruthy();
    await waitFor(() => expect(card('rank-collect').textContent).toContain('연속 실패 1회'));
    expect(card('rank-collect').textContent).toContain('실패 중');
    runCollect();
    expect(await screen.findByText('외부 채널 랭킹 수집: 성공 (시도 2회)')).toBeTruthy();
    await waitFor(() => expect(card('rank-collect').textContent).toContain('정상'));
  });
  it('빈 데이터: 기록 없음·리포트 없음, 수집하면 오늘 리포트가 생긴다', async () => {
    renderInShell(<Auto />, 'seed=42&scenario=empty');
    expect((await screen.findByTestId('mw-job-rank-collect')).textContent).toContain('기록 없음');
    expect(screen.getByText('아직 만든 리포트가 없습니다. 수집을 실행하면 리포트가 만들어집니다.')).toBeTruthy();
    runCollect();
    expect(await screen.findByText('외부 채널 랭킹 수집: 성공 (시도 1회)')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('mw-mail').textContent).toContain('· 2026-06-30'));
  });
});

const runButtons = () => screen.getAllByRole('button', { name: /^지금 실행: / });

describe('AutomationView 실패 사유', () => {
  it('수집 안 된 회차의 리포트 실패는 사유와 함께 수집을 먼저 실행하라고 안내한다', async () => {
    renderInShell(<Auto />, 'seed=42&scenario=empty');
    await screen.findByTestId('mw-job-report-build');
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 일일 리포트 생성·발송(시뮬레이션)' }));
    expect(
      await screen.findByText('일일 리포트 생성·발송(시뮬레이션): 실패 (시도 1회) · 수집되지 않은 회차 · 먼저 외부 채널 랭킹 수집을 실행하세요'),
    ).toBeTruthy();
    expect(screen.queryByText(/다시 실행하세요/)).toBeNull();
  });
});

describe('AutomationView 처리 중·진행 알림', () => {
  it('실행 중에는 모든 실행 버튼이 aria-disabled, 다시 눌러도 한 번만 실행하고 진행 알림을 보인다', async () => {
    const store = createTestStore();
    renderInShell(<Auto />, 'seed=42', store);
    await screen.findByTestId('mw-job-rank-collect');
    const live = screen.getByTestId('mw-auto-live');
    expect(live.getAttribute('role')).toBe('status');
    const release = store.hold();
    runCollect();
    expect(runButtons().every((b) => b.getAttribute('aria-disabled') === 'true' && !b.hasAttribute('disabled'))).toBe(true);
    expect(live.textContent).toBe('외부 채널 랭킹 수집 실행 중…');
    runCollect();
    fireEvent.click(screen.getByRole('button', { name: '지금 실행: 우리 채널 카탈로그 동기화' }));
    release();
    expect(await screen.findAllByText('외부 채널 랭킹 수집: 성공 (시도 1회)')).toHaveLength(1); // 토스트 한 번
    // 결과는 토스트(role=status)가 한 번 알리고, 진행 알림은 비운다(두 번 읽지 않게).
    await waitFor(() => expect(live.textContent).toBe(''));
    await waitFor(() => expect(runButtons().every((b) => b.getAttribute('aria-disabled') !== 'true')).toBe(true));
    const history = screen.getByRole('table', { name: '실행 이력 (회차 누락 포함)' });
    expect(within(history).getAllByText('2026-06-30').length).toBe(3); // 카탈로그(미리 채움)·수집·리포트 각 1회
  });
  it('실행 중에 화면을 떠났다 돌아와도 처리 중 가드와 진행 알림이 남는다(탭 전환)', async () => {
    const store = createTestStore();
    renderInShell(<Auto />, 'seed=42', store);
    await screen.findByTestId('mw-job-rank-collect');
    const release = store.hold();
    runCollect();
    fireEvent.click(screen.getByText('toggle-view'));
    expect(screen.queryByTestId('mw-job-rank-collect')).toBeNull();
    fireEvent.click(screen.getByText('toggle-view'));
    // 다시 보인 화면은 아직 조회 전이어도 진행 알림이 그대로다(실행기는 화면 밖에 있다).
    expect(screen.getByTestId('mw-auto-live').textContent).toBe('외부 채널 랭킹 수집 실행 중…');
    release();
    await screen.findByTestId('mw-job-rank-collect');
    expect(await screen.findAllByText('외부 채널 랭킹 수집: 성공 (시도 1회)')).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId('mw-auto-live').textContent).toBe(''));
    await waitFor(() => expect(runButtons().every((b) => b.getAttribute('aria-disabled') !== 'true')).toBe(true));
  });
  it('첫 조회 실패에서 다시 시도로 회복하면 화면으로 포커스를 옮긴다', async () => {
    const store = createTestStore();
    store.fail = true;
    renderInShell(<Auto />, 'seed=42', store);
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    store.fail = false;
    fireEvent.click(retry);
    await screen.findByTestId('mw-job-rank-collect');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('mw-auto')));
  });
});
