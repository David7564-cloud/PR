// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { callApi } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import { API, LC_ID, SYNC_HISTORY_KEY } from '../domain';
import { createLaunchCalendarLLM, registerLaunchCalendar } from '../handlers';
import manifest from '../manifest.json';
import { Inbox } from '../src/Inbox';
import { FAST_API, FAST_LLM, gatedSleep, NOW, VALID_INPUT } from './helpers';

/** 검토 대화상자가 열린 사이에 같은 제목의 카드를 만들어 승인 직전 중복 검사를 일으키는 도우미. */
function MakeCard() {
  const demo = useDemoWorld();
  return (
    <button
      type="button"
      onClick={() => {
        const title = document.querySelector('[data-testid=lc-extracted-title]')?.textContent ?? '';
        void callApi(demo.api, `POST ${API}/cards`, { ...VALID_INPUT, title }).then(() => demo.refresh());
      }}
    >
      make-card
    </button>
  );
}

function renderInbox(query: string, opts: { store?: KeyValueStore; sleep?: () => Promise<void> } = {}) {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/launch-calendar?${query}`]}>
        <DemoShell
          demoId={LC_ID}
          store={opts.store ?? createMemoryStore()}
          apiOptions={opts.sleep ? { ...FAST_API, sleep: opts.sleep } : FAST_API}
          workflow={manifest.workflow}
          register={(api, { seed }) => registerLaunchCalendar(api, { llm: createLaunchCalendarLLM(seed, FAST_LLM), now: () => NOW })}
          onAdd={async ({ api }) => {
            await callApi(api, `POST ${API}/feed`);
            return '추가됨';
          }}
        >
          <Inbox syncRetryDelayMs={0} />
          <MakeCard />
        </DemoShell>
      </MemoryRouter>
    </I18nProvider>,
  );
}
const item = (id: string) => document.querySelector(`[data-item-id="${id}"]`) as HTMLElement;

async function addAndSync(n: number) {
  await screen.findByText('수신함이 비어 있습니다');
  for (let i = 0; i < n; i++) {
    fireEvent.click(screen.getByText('데이터 추가'));
    await screen.findByText(`아직 가져오지 않은 소식 ${i + 1}건`);
  }
  fireEvent.click(screen.getByRole('button', { name: '새 소식 가져오기' }));
  await waitFor(() => expect(item(`inb-feed-${String(n).padStart(3, '0')}`)).toBeTruthy());
}

describe('Inbox', () => {
  it('데이터 추가 → 동기화 → AI 추출 → 검토 승인', async () => {
    renderInbox('seed=42&scenario=empty');
    expect(await screen.findByText('수신함이 비어 있습니다')).toBeTruthy();
    fireEvent.click(screen.getByText('데이터 추가'));
    expect(await screen.findByText('아직 가져오지 않은 소식 1건')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '새 소식 가져오기' }));
    await waitFor(() => expect(screen.getByTestId('lc-sync-live').textContent).toBe('성공 · 시도 1회'));
    await waitFor(() => expect(item('inb-feed-001')).toBeTruthy());
    // 합성 피드 원문은 한국어라 영어 화면에서도 lang="ko" 로 표시한다.
    expect(item('inb-feed-001').querySelector('blockquote')?.getAttribute('lang')).toBe('ko');
    fireEvent.click(within(item('inb-feed-001')).getByRole('button', { name: 'AI 추출' }));
    await waitFor(() => expect(item('inb-feed-001').getAttribute('data-status')).toBe('extracted'));
    expect(within(item('inb-feed-001')).getByText('AI 시뮬레이션')).toBeTruthy();
    expect(within(item('inb-feed-001')).getByText(/신뢰도 90%/)).toBeTruthy();
    fireEvent.click(within(item('inb-feed-001')).getByRole('button', { name: '검토·승인' }));
    const dialog = screen.getByRole('dialog', { name: '검토 후 반영' });
    expect((within(dialog).getByLabelText('새 카드로 등록') as HTMLInputElement).checked).toBe(true);
    expect(within(dialog).getByText('AI 시뮬레이션')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(item('inb-feed-001').getAttribute('data-status')).toBe('approved'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('승인해 카드에 반영했습니다.')).toBeTruthy();
  });
  it('모두 추출: 실패 사유와 낮은 신뢰도 경고, 반려', async () => {
    renderInbox('seed=42&scenario=empty');
    await addAndSync(3);
    fireEvent.click(screen.getByRole('button', { name: '새 항목 모두 추출' }));
    await waitFor(() => expect(item('inb-feed-003').getAttribute('data-status')).toBe('extracted'));
    expect(item('inb-feed-002').getAttribute('data-status')).toBe('failed');
    expect(within(item('inb-feed-002')).getByText('날짜를 찾지 못했습니다.')).toBeTruthy();
    expect(within(item('inb-feed-003')).getByText(/신뢰도 낮음/)).toBeTruthy();
    fireEvent.click(within(item('inb-feed-002')).getByRole('button', { name: '반려' }));
    await waitFor(() => expect(item('inb-feed-002').getAttribute('data-status')).toBe('rejected'));
  });
  it('추출에 실패한 항목도 제목·날짜를 직접 채워 승인한다(빈 값은 필드 오류)', async () => {
    renderInbox('seed=42&scenario=empty');
    await addAndSync(2);
    fireEvent.click(within(item('inb-feed-002')).getByRole('button', { name: 'AI 추출' }));
    await waitFor(() => expect(item('inb-feed-002').getAttribute('data-status')).toBe('failed'));
    fireEvent.click(within(item('inb-feed-002')).getByRole('button', { name: '검토·승인' }));
    const dialog = screen.getByRole('dialog', { name: '검토 후 반영' });
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    expect(within(dialog).getAllByText('필수 항목입니다.')).toHaveLength(2);
    fireEvent.change(within(dialog).getByLabelText('제목'), { target: { value: 'Manual Title 01' } });
    fireEvent.change(within(dialog).getByLabelText('공개(예정)일'), { target: { value: '2026-07-20' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(item('inb-feed-002').getAttribute('data-status')).toBe('approved'));
  });
  it('승인 직전 중복(DUPLICATE): 후보 카드를 보이고, 확인을 체크해 다시 보내면 등록된다', async () => {
    renderInbox('seed=42&scenario=empty');
    await addAndSync(1);
    fireEvent.click(within(item('inb-feed-001')).getByRole('button', { name: 'AI 추출' }));
    await waitFor(() => expect(item('inb-feed-001').getAttribute('data-status')).toBe('extracted'));
    const title = within(item('inb-feed-001')).getByTestId('lc-extracted-title').textContent!;
    fireEvent.click(within(item('inb-feed-001')).getByRole('button', { name: '검토·승인' }));
    const dialog = screen.getByRole('dialog', { name: '검토 후 반영' });
    fireEvent.click(screen.getByText('make-card'));
    await waitFor(() => expect(within(item('inb-feed-001')).getByText(`중복 후보: ${title} (2026-07-15)`)).toBeTruthy());
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    expect(await within(dialog).findByText(`중복 후보: ${title} (2026-07-15)`)).toBeTruthy();
    expect(screen.getByText('요청이 실패했습니다: 중복 후보가 있어 확인이 필요함')).toBeTruthy();
    expect(item('inb-feed-001').getAttribute('data-status')).toBe('extracted');
    fireEvent.click(within(dialog).getByLabelText('중복 후보가 있지만 새 카드로 등록합니다'));
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(item('inb-feed-001').getAttribute('data-status')).toBe('approved'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('처리 뒤 포커스: 추출 → 그 항목의 검토 버튼, 반려 → 다음 항목의 처리 버튼, 마지막 승인 → 목록 제목', async () => {
    renderInbox('seed=42&scenario=empty');
    await addAndSync(2);
    // 목록은 최신 날짜 먼저(둘 다 같은 날) → id 순: inb-feed-001, inb-feed-002
    const extractBtn = within(item('inb-feed-001')).getByRole('button', { name: 'AI 추출' });
    extractBtn.focus();
    fireEvent.click(extractBtn);
    await waitFor(() => expect(item('inb-feed-001').getAttribute('data-status')).toBe('extracted'));
    await waitFor(() => expect(document.activeElement).toBe(within(item('inb-feed-001')).getByRole('button', { name: '검토·승인' })));
    fireEvent.click(within(item('inb-feed-002')).getByRole('button', { name: '반려' }));
    await waitFor(() => expect(item('inb-feed-002').getAttribute('data-status')).toBe('rejected'));
    await waitFor(() => expect(item('inb-feed-001').contains(document.activeElement)).toBe(true));
    fireEvent.click(within(item('inb-feed-001')).getByRole('button', { name: '검토·승인' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '승인하고 반영' }));
    await waitFor(() => expect(item('inb-feed-001').getAttribute('data-status')).toBe('approved'));
    await waitFor(() => expect(document.activeElement?.id).toBe('lc-inbox-h'));
  });
  it('동기화 버튼은 실행 중 aria-disabled 로 포커스를 지키고, 라이브 영역은 처음부터 있다', async () => {
    renderInbox('seed=42&scenario=empty');
    await screen.findByText('수신함이 비어 있습니다');
    expect(screen.getByTestId('lc-sync-live').textContent).toBe('');
    const run = screen.getByRole('button', { name: '새 소식 가져오기' }) as HTMLButtonElement;
    run.focus();
    fireEvent.click(run);
    expect(run.disabled).toBe(false);
    await waitFor(() => expect(screen.getByTestId('lc-sync-live').textContent).toBe('성공 · 시도 1회'));
    expect(document.activeElement).toBe(run);
  });
  it('오류 시나리오: 동기화는 1차 실패 후 자동 재시도해 성공하고 이력 표에 남는다', async () => {
    renderInbox('seed=42&scenario=error');
    fireEvent.click(await screen.findByRole('button', { name: '새 소식 가져오기' }));
    await waitFor(() => expect(screen.getByTestId('lc-sync-live').textContent).toBe('성공 · 시도 2회'));
    const table = await screen.findByRole('table', { name: '동기화 실행 이력' });
    expect(within(table).getByText('시뮬레이션 타임아웃')).toBeTruthy();
  });
  it('동기화가 처리 중일 때 시드를 바꾸면 늦은 결과를 알리지 않고, 새 세계의 실행 이력에도 남기지 않는다', async () => {
    const gated = gatedSleep();
    const store = createMemoryStore();
    renderInbox('seed=42&scenario=empty', { store, sleep: gated.sleep });
    await screen.findByText('수신함이 비어 있습니다');
    fireEvent.click(screen.getByText('데이터 추가'));
    await screen.findByText('아직 가져오지 않은 소식 1건');
    gated.hold();
    fireEvent.click(screen.getByRole('button', { name: '새 소식 가져오기' }));
    await waitFor(() => expect(gated.isHeld()).toBe(true));
    const seed = screen.getByLabelText('시드');
    fireEvent.change(seed, { target: { value: '9' } });
    fireEvent.keyDown(seed, { key: 'Enter' });
    await waitFor(() => expect(screen.getByRole('note').textContent).toContain('seed 9'));
    expect(await screen.findByText('수신함이 비어 있습니다')).toBeTruthy();
    gated.open();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/^동기화 (완료|실패)/)).toBeNull();
    expect(await store.get(SYNC_HISTORY_KEY)).toBeUndefined();
    expect(screen.queryByRole('table', { name: '동기화 실행 이력' })).toBeNull();
  });
});
