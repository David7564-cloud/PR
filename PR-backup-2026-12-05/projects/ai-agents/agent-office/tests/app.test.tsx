// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { RegisterHandlers } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import { MockApiError } from '@shared/mock-api/types';
import { API, STATE_KEY, type AoState } from '../domain';
import { createAgentOfficeLLM, registerAgentOffice } from '../handlers';
import manifest from '../manifest.json';
import AgentOfficeDemo from '../src';
import { AgentOfficeApp } from '../src/AgentOfficeApp';
import { CANDIDATES, FAST_API, FAST_LLM, FOLLOW_UP, LUNCH, SCHEDULE } from './helpers';

vi.mock('@app/registry', () => ({ registry: { entries: [] } }));

function renderDemo(query = 'seed=42', store: KeyValueStore = createMemoryStore(), stepDelayMs = 0) {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/agent-office?${query}`]}>
        <AgentOfficeDemo store={store} apiOptions={FAST_API} llmOptions={FAST_LLM} candidates={CANDIDATES} stepDelayMs={stepDelayMs} retryDelayMs={0} />
      </MemoryRouter>
    </I18nProvider>,
  );
}

/** 핸들러 등록을 바꿔(앞에 등록한 경로가 먼저 맞는다) 특정 요청의 실패를 재현한다. */
function renderWithRegister(register: RegisterHandlers, store: KeyValueStore = createMemoryStore()) {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={['/demo/agent-office?seed=42']}>
        <DemoShell demoId="agent-office" store={store} apiOptions={FAST_API} workflow={manifest.workflow} register={register}>
          <AgentOfficeApp stepDelayMs={0} retryDelayMs={0} />
        </DemoShell>
      </MemoryRouter>
    </I18nProvider>,
  );
}

/** 상태 키 get 호출마다 plan 의 앞에서 하나씩 꺼내 true 면 실패시키는 저장소(다시 읽기 실패 재현용). */
function flakyStore() {
  const base = createMemoryStore();
  const plan: boolean[] = [];
  const store: KeyValueStore = {
    ...base,
    get: async <T,>(key: string) => {
      if (key === STATE_KEY && plan.shift()) throw new Error('flaky');
      return base.get<T>(key);
    },
  };
  return { store, plan };
}

/** hold(n) 뒤에는 상태 키 get 을 n 번만 통과시키고 나머지는 open() 때까지 붙잡는 저장소(다시 읽기 지연 재현용). */
function gatedStore() {
  const base = createMemoryStore();
  let pass = 0;
  let gate: Promise<void> | null = null;
  let release = () => {};
  const store: KeyValueStore = {
    ...base,
    get: async <T,>(key: string) => {
      if (key === STATE_KEY && gate) {
        if (pass > 0) pass -= 1;
        else await gate;
      }
      return base.get<T>(key);
    },
  };
  return {
    store,
    hold(passFirst: number) {
      pass = passFirst;
      gate = new Promise<void>((resolve) => (release = resolve));
    },
    open() {
      gate = null;
      release();
    },
  };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const statuses = () => screen.getAllByTestId('ao-agent').map((li) => li.getAttribute('data-status'));
const statusOf = (agentId: string) => document.querySelector(`[data-testid=ao-agent][data-agent-id=${agentId}]`)?.getAttribute('data-status');
const nodeState = (node: string) => document.querySelector(`[data-testid=ao-graph-node][data-node=${node}]`)?.getAttribute('data-state');
const turns = () => screen.getAllByTestId('ao-turn');
const stepOf = (turn: HTMLElement, stepId: string) => turn.querySelector(`[data-testid=ao-step][data-step-id=${stepId}]`);
const input = () => screen.getByLabelText('지시 입력');

function send(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /^(보내기|이어서 보내기)$/ }));
}

describe('Agent Office 데모', () => {
  it('예시 지시 → 라우팅 → 승인 대기 → 승인하고 실행 → 결과 → 같은 세션에 이어서 지시', async () => {
    renderDemo();
    expect(await screen.findAllByTestId('ao-agent')).toHaveLength(4);
    expect(screen.getByRole('log', { name: '대화 기록' })).toBeTruthy();
    fireEvent.click(document.querySelector('[data-sample=schedule]')!);
    expect((input() as HTMLTextAreaElement).value).toContain('공개 일정이 밀렸는지');
    fireEvent.click(screen.getByRole('button', { name: '보내기' }));
    const turn = await screen.findByTestId('ao-turn');
    expect(within(turn).getByTestId('ao-route').getAttribute('data-selected-id')).toBe('schedule-board');
    expect(statuses()).toEqual(['waiting', 'waiting', 'waiting', 'waiting']);
    expect(nodeState('approval')).toBe('active');
    // 새 지시를 보내면 포커스는 새 턴 제목(h3)으로 간다.
    await waitFor(() => expect(document.activeElement).toBe(within(turn).getByRole('heading', { level: 3, name: '지시 1' })));

    fireEvent.click(within(turn).getByRole('button', { name: '승인하고 실행' }));
    const summary = await within(turn).findByTestId('ao-summary');
    expect(summary.textContent).toContain('일정 보드 대상 4/4단계 완료');
    expect(within(turn).getByTestId('ao-timeline').getAttribute('data-run-status')).toBe('success');
    await waitFor(() => expect(statuses()).toEqual(['idle', 'idle', 'idle', 'idle']));
    expect(nodeState('result')).toBe('done');
    // 실행이 끝나면 포커스는 결과 요약으로 간다.
    await waitFor(() => expect(document.activeElement).toBe(within(turn).getByTestId('ao-summary')));

    fireEvent.click(within(turn).getByRole('button', { name: '이 세션에 이어서 지시' }));
    expect(document.activeElement).toBe(input());
    send(FOLLOW_UP);
    await waitFor(() => expect(turns()).toHaveLength(2));
    expect(within(turns()[1]).getByTestId('ao-route').getAttribute('data-selected-id')).toBe('schedule-board');
    expect(screen.getAllByTestId('ao-session')).toHaveLength(1);
  });

  it('계획 수정(대상 변경·QA 제외) 후 실행하고, 새 세션은 반려한다', async () => {
    renderDemo();
    await screen.findAllByTestId('ao-agent');
    send(SCHEDULE);
    const turn = await screen.findByTestId('ao-turn');
    fireEvent.click(within(turn).getByRole('button', { name: '계획 수정' }));
    const dialog = screen.getByRole('dialog', { name: '계획 수정' });
    fireEvent.change(within(dialog).getByLabelText('대상 프로젝트'), { target: { value: 'sales-studio' } });
    fireEvent.click(within(dialog).getAllByRole('checkbox')[2]);
    fireEvent.click(within(dialog).getByRole('button', { name: '수정 저장' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await within(turn).findByText('사람이 수정함')).toBeTruthy();
    expect(turn.querySelector('[data-testid=ao-plan] [data-step-id=step-3]')?.getAttribute('data-skipped')).toBe('true');
    expect(statusOf('agent-qa')).toBe('idle');

    fireEvent.click(within(turn).getByRole('button', { name: '승인하고 실행' }));
    expect((await within(turn).findByTestId('ao-summary')).textContent).toContain('매출 분석 대상 3/3단계 완료');
    expect(stepOf(turn, 'step-3')?.getAttribute('data-status')).toBe('skipped');

    fireEvent.click(screen.getByRole('button', { name: '새 세션' }));
    send(SCHEDULE);
    await waitFor(() => expect(screen.getAllByTestId('ao-session')).toHaveLength(2));
    await waitFor(() => expect(screen.getByTestId('ao-turn').getAttribute('data-status')).toBe('planned'));
    fireEvent.click(within(screen.getByTestId('ao-turn')).getByRole('button', { name: '반려' }));
    await waitFor(() => expect(screen.getByTestId('ao-turn').getAttribute('data-status')).toBe('rejected'));
    expect(statuses()).toEqual(['idle', 'idle', 'idle', 'idle']);
    // 반려 뒤 다음 행동(새 지시 입력)으로 포커스.
    await waitFor(() => expect(document.activeElement).toBe(input()));
  });

  it('대상 없음 지시: 안내만 있고 승인 버튼이 없으며, 다음 지시는 보낼 수 있다', async () => {
    renderDemo();
    await screen.findAllByTestId('ao-agent');
    send(LUNCH);
    const turn = await screen.findByTestId('ao-turn');
    expect(within(turn).getByText('맞는 프로젝트를 찾지 못했습니다. 다른 말로 지시해 보세요.')).toBeTruthy();
    expect(within(turn).queryByRole('button', { name: '승인하고 실행' })).toBeNull();
    expect(nodeState('router')).toBe('failed');
    await waitFor(() => expect(screen.getByRole('button', { name: '이어서 보내기' }).getAttribute('aria-disabled')).not.toBe('true'));
  });

  it('빈 데이터 시나리오: 라우팅 후보 0 안내, 세션 없음, 모든 지시는 대상 없음', async () => {
    renderDemo('seed=42&scenario=empty');
    expect(await screen.findByText('빈 데이터 시나리오: 라우팅할 프로젝트가 없습니다.')).toBeTruthy();
    expect(screen.getByText('아직 세션이 없습니다.')).toBeTruthy();
    send(SCHEDULE);
    expect((await screen.findByTestId('ao-turn')).getAttribute('data-status')).toBe('no-match');
  });

  it('오류 시나리오: 첫 조회 실패 → 다시 시도, 1차 실행은 재시도 후 성공, 2차 실행은 QA 실패 → 다시 실행', async () => {
    renderDemo('seed=42&scenario=error');
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await screen.findAllByTestId('ao-agent');
    // 첫 조회 실패에서 회복하면 포커스는 데모 본문으로 간다(본문 밖으로 빠지지 않게).
    await waitFor(() => expect(document.activeElement?.classList.contains('ao')).toBe(true));
    send(SCHEDULE);
    const first = await screen.findByTestId('ao-turn');
    fireEvent.click(within(first).getByRole('button', { name: '승인하고 실행' }));
    await within(first).findByTestId('ao-summary');
    expect(stepOf(first, 'step-2')?.textContent).toContain('시도 2회');

    send(FOLLOW_UP);
    await waitFor(() => expect(turns()).toHaveLength(2));
    const second = turns()[1];
    fireEvent.click(within(second).getByRole('button', { name: '승인하고 실행' }));
    await waitFor(() => expect(second.getAttribute('data-status')).toBe('failed'));
    expect(stepOf(second, 'step-3')?.getAttribute('data-status')).toBe('failed');
    expect(stepOf(second, 'step-4')?.getAttribute('data-status')).toBe('cancelled');
    expect(statusOf('agent-qa')).toBe('error');
    expect(nodeState('execution')).toBe('failed');
    // 실패하면 포커스는 다시 실행 버튼으로 간다.
    await waitFor(() => expect(document.activeElement).toBe(within(second).getByRole('button', { name: '다시 실행' })));

    fireEvent.click(within(second).getByRole('button', { name: '다시 실행' }));
    await waitFor(() => expect(second.getAttribute('data-status')).toBe('done'));
    expect(within(second).getByText('이전 실행 1회')).toBeTruthy();
  });

  it('승인을 빠르게 두 번 눌러도 실행은 한 번만 일어난다', async () => {
    renderDemo();
    await screen.findAllByTestId('ao-agent');
    send(SCHEDULE);
    const turn = await screen.findByTestId('ao-turn');
    const approve = within(turn).getByRole('button', { name: '승인하고 실행' });
    fireEvent.click(approve);
    fireEvent.click(approve);
    await within(turn).findByTestId('ao-summary');
    expect(within(turn).queryByText(/^이전 실행/)).toBeNull();
    expect(screen.queryByText(/^요청이 실패했습니다/)).toBeNull();
  });

  it('다시 읽기가 실패해도 마지막 내용을 그대로 보이고, 알림의 다시 시도로 회복한다', async () => {
    const { store, plan } = flakyStore();
    renderDemo('seed=42', store);
    await screen.findAllByTestId('ao-agent');
    send(SCHEDULE);
    const turn = await screen.findByTestId('ao-turn');
    await waitFor(() => expect(turn.getAttribute('data-status')).toBe('planned'));
    // 반려 요청의 읽기는 성공시키고, 그 뒤의 사무실·세션 다시 읽기 두 번을 실패시킨다.
    plan.push(false, true, true);
    fireEvent.click(within(turn).getByRole('button', { name: '반려' }));
    expect(await screen.findByText('최신 내용을 불러오지 못해 이전 내용을 보여 줍니다.')).toBeTruthy();
    expect(screen.getAllByTestId('ao-agent')).toHaveLength(4);
    expect(screen.getByTestId('ao-turn')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.getByTestId('ao-turn').getAttribute('data-status')).toBe('rejected'));
    await waitFor(() => expect(screen.queryByText('최신 내용을 불러오지 못해 이전 내용을 보여 줍니다.')).toBeNull());
  });

  it('세션은 저장소에 남아 다시 열어 이어갈 수 있다', async () => {
    const store = createMemoryStore();
    const first = renderDemo('seed=42', store);
    await screen.findAllByTestId('ao-agent');
    send(SCHEDULE);
    await screen.findByTestId('ao-turn');
    first.unmount();

    renderDemo('seed=42', store);
    fireEvent.click(await screen.findByRole('button', { name: `세션 열기: ${SCHEDULE}` }));
    const turn = await screen.findByTestId('ao-turn');
    expect(turn.getAttribute('data-status')).toBe('planned');
    expect(within(turn).getByRole('button', { name: '승인하고 실행' })).toBeTruthy();
  });

  it('툴바의 데이터 추가는 예시 지시로 새 세션을 만든다', async () => {
    renderDemo();
    await screen.findAllByTestId('ao-agent');
    fireEvent.click(screen.getByRole('button', { name: '데이터 추가' }));
    expect(await screen.findByText(/^예시 지시로 새 세션을 만들었습니다/)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId('ao-session')).toHaveLength(1));
  });

  it('단계의 모든 시도가 타임아웃이면(핸들러에 닿지 않음) 그 단계를 실패와 이유로 기록하고 담당자는 오류', async () => {
    renderWithRegister((api, { seed }) => {
      api.register(`POST ${API}/sessions/:id/turns/:turnId/steps/:stepId`, () => {
        throw new MockApiError('SIMULATED_TIMEOUT', 'timeout');
      });
      registerAgentOffice(api, { llm: createAgentOfficeLLM(seed, FAST_LLM), candidates: CANDIDATES });
    });
    await screen.findAllByTestId('ao-agent');
    send(SCHEDULE);
    const turn = await screen.findByTestId('ao-turn');
    fireEvent.click(within(turn).getByRole('button', { name: '승인하고 실행' }));
    await waitFor(() => expect(turn.getAttribute('data-status')).toBe('failed'));
    const step1 = stepOf(turn, 'step-1')!;
    expect(step1.getAttribute('data-status')).toBe('failed');
    expect(step1.textContent).toContain('시뮬레이션 타임아웃');
    expect(step1.textContent).toContain('시도 2회');
    expect(['step-2', 'step-3', 'step-4'].map((id) => stepOf(turn, id)?.getAttribute('data-status'))).toEqual(['cancelled', 'cancelled', 'cancelled']);
    expect(statusOf('agent-analyst')).toBe('error');
  });

  it('실행 중에 화면을 떠나면 실행 루프가 멈추고 마무리 요청도 보내지 않는다', async () => {
    const store = createMemoryStore();
    const view = renderDemo('seed=42', store, 200);
    await screen.findAllByTestId('ao-agent');
    send(SCHEDULE);
    const turn = await screen.findByTestId('ao-turn');
    fireEvent.click(within(turn).getByRole('button', { name: '승인하고 실행' }));
    await waitFor(() => expect(stepOf(turn, 'step-1')?.getAttribute('data-status')).toBe('success'));
    view.unmount();
    await wait(500);
    const run = (await store.get<AoState>(STATE_KEY))!.sessions[0].turns[0].runs[0];
    expect(run.status).toBe('running');
    expect(run.steps.map((x) => x.status)).toEqual(['success', 'pending', 'pending', 'pending']);
  });

  it('실행 중에 시드를 바꾸면 이전 실행은 멈추고 새 세계의 저장 상태를 덮어쓰지 않는다', async () => {
    const store = createMemoryStore();
    renderDemo('seed=42', store, 200);
    await screen.findAllByTestId('ao-agent');
    send(SCHEDULE);
    const turn = await screen.findByTestId('ao-turn');
    fireEvent.click(within(turn).getByRole('button', { name: '승인하고 실행' }));
    await waitFor(() => expect(stepOf(turn, 'step-1')?.getAttribute('data-status')).toBe('success'));
    const seed = screen.getByLabelText('시드');
    fireEvent.change(seed, { target: { value: '9' } });
    fireEvent.keyDown(seed, { key: 'Enter' });
    expect(await screen.findByText('아직 세션이 없습니다.')).toBeTruthy();
    await wait(600);
    const saved = (await store.get<AoState>(STATE_KEY))!;
    expect(saved.seed).toBe(9);
    expect(saved.sessions).toEqual([]);
    expect(screen.queryByText(/^요청이 실패했습니다/)).toBeNull();
  });

  it('승인 요청이 처리 중일 때 시드를 바꾸면 늦게 온 실패를 알리지 않는다(새 세계 화면에 이전 요청의 토스트 없음)', async () => {
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    let held = false;
    renderWithRegister((api, { seed }) => {
      api.register(`POST ${API}/sessions/:id/turns/:turnId/approve`, async () => {
        if (held) throw new MockApiError('INVALID_STATE', 'late');
        held = true;
        await gate;
        throw new MockApiError('INVALID_STATE', 'late');
      });
      registerAgentOffice(api, { llm: createAgentOfficeLLM(seed, FAST_LLM), candidates: CANDIDATES });
    });
    await screen.findAllByTestId('ao-agent');
    send(SCHEDULE);
    const turn = await screen.findByTestId('ao-turn');
    await waitFor(() => expect(turn.getAttribute('data-status')).toBe('planned'));
    fireEvent.click(within(turn).getByRole('button', { name: '승인하고 실행' }));
    await waitFor(() => expect(held).toBe(true));
    const seed = screen.getByLabelText('시드');
    fireEvent.change(seed, { target: { value: '9' } });
    fireEvent.keyDown(seed, { key: 'Enter' });
    expect(await screen.findByText('아직 세션이 없습니다.')).toBeTruthy();
    open();
    await wait(50);
    expect(screen.queryByText(/^요청이 실패했습니다/)).toBeNull();
  });

  it('계획 수정을 저장하면 다시 읽기를 기다리지 않고 수정된 계획을 바로 보인다(이전 계획이 깜박이지 않음)', async () => {
    const gated = gatedStore();
    renderDemo('seed=42', gated.store);
    await screen.findAllByTestId('ao-agent');
    send(SCHEDULE);
    const turn = await screen.findByTestId('ao-turn');
    await waitFor(() => expect(turn.getAttribute('data-status')).toBe('planned'));
    fireEvent.click(within(turn).getByRole('button', { name: '계획 수정' }));
    const dialog = screen.getByRole('dialog', { name: '계획 수정' });
    fireEvent.change(within(dialog).getByLabelText('대상 프로젝트'), { target: { value: 'sales-studio' } });
    // 수정 요청(PUT)의 읽기 한 번만 통과시키고, 뒤따르는 사무실·세션 다시 읽기는 붙잡는다.
    gated.hold(1);
    fireEvent.click(within(dialog).getByRole('button', { name: '수정 저장' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const current = screen.getByTestId('ao-turn');
    expect(within(current).getByText('사람이 수정함')).toBeTruthy();
    expect(within(current).getByText('review_checklist')).toBeTruthy();
    gated.open();
    await waitFor(() => expect(within(screen.getByTestId('ao-turn')).getByText('사람이 수정함')).toBeTruthy());
  });
});
