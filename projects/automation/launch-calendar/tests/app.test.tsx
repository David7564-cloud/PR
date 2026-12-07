// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { callApi } from '@shared/demo-kit/callApi';
import { useDemoWorld, type DemoWorldValue } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore } from '@shared/mock-api/store';
import { API, LC_ID, type BoardData } from '../domain';
import { createLaunchCalendarLLM, registerLaunchCalendar } from '../handlers';
import manifest from '../manifest.json';
import type { ScoreResult } from '../score';
import LaunchCalendarDemo from '../src';
import { LaunchCalendarApp } from '../src/LaunchCalendarApp';
import { FAST_API, FAST_LLM, gatedSleep } from './helpers';

// 이 파일은 데모 전체를 그리는 화면 테스트라 전체 실행 부하에서 한 테스트가 10초(기본값)를 넘은 적이 있다
// (export 폴더 검증, 단독 실행 3.4초). 기대값은 그대로 두고 이 파일의 제한 시간만 늘린다.
vi.setConfig({ testTimeout: 30_000 });

/** 테스트에서 현재 주소의 ? 뒤를 읽는다. */
function Probe() {
  const { search } = useLocation();
  return <output data-testid="loc">{search}</output>;
}

function renderDemo(query = 'seed=42') {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/launch-calendar?${query}`]}>
        <LaunchCalendarDemo store={createMemoryStore()} apiOptions={FAST_API} llmOptions={FAST_LLM} />
        <Probe />
      </MemoryRouter>
    </I18nProvider>,
  );
}

/** 데모 세계(API)를 테스트가 직접 부를 수 있게 같은 틀 안에 둔다. 앱의 실행 취소 기록 밖에서 서버 상태를 바꿀 때 쓴다. */
function WorldProbe({ out }: { out: { current: DemoWorldValue | null } }) {
  out.current = useDemoWorld();
  return null;
}

/** 요청을 엿보는 콜백. 응답 약속(p)도 넘겨 테스트가 응답 시점을 기다릴 수 있게 한다. */
type OnRequest = (spec: string, body: unknown, p: Promise<unknown>) => void;

function renderShell(query = 'seed=42', apiOptions = FAST_API, onRequest?: OnRequest) {
  const world: { current: DemoWorldValue | null } = { current: null };
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/launch-calendar?${query}`]}>
        <DemoShell
          demoId={LC_ID}
          store={createMemoryStore()}
          apiOptions={apiOptions}
          workflow={manifest.workflow}
          register={(api, { seed }) => {
            if (onRequest) {
              const request = api.request.bind(api);
              api.request = <T,>(spec: string, body?: unknown) => {
                const p = request<T>(spec, body);
                onRequest(spec, body, p);
                return p;
              };
            }
            registerLaunchCalendar(api, { llm: createLaunchCalendarLLM(seed, FAST_LLM) });
          }}
        >
          <LaunchCalendarApp />
          <WorldProbe out={world} />
        </DemoShell>
      </MemoryRouter>
    </I18nProvider>,
  );
  const call = <T,>(spec: string, body?: unknown) => callApi<T>(world.current!.api, spec, body);
  return { world, call };
}

const LIST = '공개 일정 카드 목록';
const rows = () => screen.queryAllByTestId('lc-row');
const loc = () => screen.getByTestId('loc').textContent ?? '';
const tileIds = (segment: string) =>
  [...document.querySelectorAll(`[data-segment="${segment}"] [data-testid="lc-tile"]`)].map((e) => e.getAttribute('data-card-id'));
const tileOf = (segment: string, id: string) =>
  document.querySelector<HTMLElement>(`[data-segment="${segment}"] [data-testid="lc-tile"][data-card-id="${id}"]`);
const rowOf = (id: string) => rows().find((r) => r.getAttribute('data-card-id') === id)!;
const undoButton = () => screen.getByRole('button', { name: '실행 취소' }) as HTMLButtonElement;
const redoButton = () => screen.getByRole('button', { name: '다시 실행' }) as HTMLButtonElement;
/** 줄의 협업 상태 배지로 값을 고른다. */
function setCollabInRow(id: string, name: string) {
  fireEvent.click(within(rowOf(id)).getByRole('button', { name: /^협업 상태 바꾸기: / }));
  fireEvent.click(screen.getByRole('menuitemradio', { name }));
}

afterEach(() => localStorage.clear());

describe('Launch Calendar 앱', () => {
  it('기본 화면: 사이드바, 리스트 40행, 카드 패널 3구간, 보기 전환은 주소에 남는다', async () => {
    renderDemo();
    await screen.findByRole('table', { name: LIST });
    expect(rows()).toHaveLength(40);
    expect(screen.getByRole('navigation', { name: '출시 캘린더 메뉴' })).toBeTruthy();
    const panel = screen.getByRole('region', { name: '카드 패널' });
    expect([...panel.querySelectorAll('[data-segment]')].map((e) => e.getAttribute('data-segment'))).toEqual(['curated', 'auto', 'skip']);
    expect(panel.querySelectorAll('[data-testid="lc-tile"]')).toHaveLength(40);
    const views = screen.getByRole('group', { name: '보기' });
    expect(within(views).getByRole('button', { name: '리스트' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(views).getByRole('button', { name: '월 캘린더' }));
    expect(loc()).toContain('view=month');
    expect(screen.getByRole('button', { name: '이전 달' })).toBeTruthy();
    fireEvent.click(within(views).getByRole('button', { name: '통계' }));
    expect(loc()).toContain('view=stats');
    expect(screen.getByRole('region', { name: '통계' })).toBeTruthy();
  });

  it('종류와 칩: 업데이트만 보이고, 칩 건수는 칩 자신을 빼고 센다', async () => {
    renderDemo();
    await screen.findByRole('table', { name: LIST });
    fireEvent.click(screen.getByRole('button', { name: '업데이트' }));
    expect(rows()).toHaveLength(10);
    expect(loc()).toContain('kind=update');
    const chips = () => within(screen.getByRole('group', { name: '빠른 조건' })).getAllByRole('button');
    expect(chips()[0].getAttribute('aria-label')).toBe('전체 10건');
    const undated = chips().find((c) => c.getAttribute('aria-label')?.startsWith('날짜 미정'))!;
    const n = Number(/(\d+)건$/.exec(undated.getAttribute('aria-label') ?? '')?.[1]);
    fireEvent.click(undated);
    expect(loc()).toContain('chip=undated');
    expect(rows()).toHaveLength(n);
    expect(chips()[0].getAttribute('aria-label')).toBe('전체 10건');
  });

  it('협업 상태를 진행으로 바꾸면 자동수집에서 큐레이션 구간으로 옮기고, 실행 취소하면 돌아온다', async () => {
    renderDemo();
    await screen.findByRole('table', { name: LIST });
    const id = tileIds('auto')[0];
    expect(id).toBeTruthy();
    const row = rows().find((r) => r.getAttribute('data-card-id') === id)!;
    fireEvent.click(within(row).getByRole('button', { name: /^협업 상태 바꾸기: / }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '진행' }));
    await waitFor(() => expect(tileIds('curated')).toContain(id));
    expect(tileIds('auto')).not.toContain(id);
    expect(await screen.findByText(/카드를 바꿨습니다\.$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(tileIds('auto')).toContain(id));
    expect(await screen.findByText('실행 취소: 카드 수정')).toBeTruthy();
    expect((screen.getByRole('button', { name: '다시 실행' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('새 카드를 저장하면 41행, 실행 취소하면 40행', async () => {
    renderDemo();
    await screen.findByRole('table', { name: LIST });
    expect((screen.getByRole('button', { name: '실행 취소' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '새 카드' }));
    const dialog = await screen.findByRole('dialog', { name: '새 카드' });
    fireEvent.change(within(dialog).getByLabelText('콘텐츠명'), { target: { value: 'Project Sample 99' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(rows()).toHaveLength(41));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('저장했습니다.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '실행 취소' }));
    await waitFor(() => expect(rows()).toHaveLength(40));
  });

  it('사이드바 페이지: 할 일·동기화 현황·변경 이력·필드 관리, 주소에 남는다', async () => {
    renderDemo();
    await screen.findByRole('table', { name: LIST });
    const nav = screen.getByRole('navigation', { name: '출시 캘린더 메뉴' });
    const go = (name: string) => fireEvent.click(within(nav).getByRole('button', { name }));
    go('할 일');
    expect(screen.getByRole('heading', { name: '할 일' })).toBeTruthy();
    expect(loc()).toContain('page=todo');
    expect(screen.queryByRole('group', { name: '빠른 조건' })).toBeNull();
    go('동기화 현황');
    expect(await screen.findAllByTestId('lc-job')).toHaveLength(5);
    go('변경 이력');
    expect(await screen.findByRole('heading', { name: '변경 이력' })).toBeTruthy();
    go('필드 관리');
    expect(await screen.findAllByTestId('lc-field-row')).toHaveLength(1);
    expect(loc()).toContain('page=fields');
  });

  it('빈 시나리오는 빈 상태와 새 카드 버튼', async () => {
    renderDemo('seed=42&scenario=empty');
    expect(await screen.findByText('등록된 카드가 없습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '새 카드' })).toBeTruthy();
  });

  it('오류 시나리오: 첫 조회 실패 뒤 다시 시도하면 리스트', async () => {
    renderDemo('seed=42&scenario=error');
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('table', { name: LIST })).toBeTruthy();
  });
});

describe('Launch Calendar 앱: 실행 취소 응답', () => {
  it('되돌릴 내용이 이미 같으면(바뀐 카드 0장) 바뀐 내용 없음을 알리고 스택은 움직인다', async () => {
    const { world, call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const id = tileIds('auto')[0]!;
    const original = tileOf('auto', id)!.getAttribute('data-collab')!;
    setCollabInRow(id, '진행');
    await waitFor(() => expect(tileIds('curated')).toContain(id));
    // 실행 취소 기록 밖에서 원래 값으로 돌려 둔다.
    await call(`PATCH ${API}/cards/${id}`, { collab: original });
    act(() => world.current!.refresh());
    await waitFor(() => expect(tileIds('auto')).toContain(id));
    undoButton().focus();
    fireEvent.click(undoButton());
    expect(await screen.findByText('실행 취소: 카드 수정 (바뀐 내용 없음)')).toBeTruthy();
    expect(undoButton().disabled).toBe(true);
    expect(redoButton().disabled).toBe(false);
    // 누른 실행 취소가 잠기면 포커스는 다시 실행으로 간다.
    await waitFor(() => expect(document.activeElement).toBe(redoButton()));
  });

  it('지운 카드를 되살릴 때 다른 카드가 쓰게 된 상품 ID·링크를 비웠으면 알린다', async () => {
    const { world, call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const a = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.productId !== '' && c.link !== '')!;
    expect(a).toBeDefined();
    fireEvent.click(within(rowOf(a.id)).getByRole('checkbox', { name: `선택: ${a.title}` }));
    fireEvent.click(screen.getByRole('button', { name: '선택 삭제' }));
    await waitFor(() => expect(rows()).toHaveLength(39));
    await call(`POST ${API}/cards`, { title: 'Project Sample 77', productId: a.productId, link: a.link });
    act(() => world.current!.refresh());
    await waitFor(() => expect(rows()).toHaveLength(40));
    fireEvent.click(undoButton());
    await waitFor(() => expect(rows()).toHaveLength(41));
    // 동작 변경(#67): 필드 단위 되돌림에도 같은 알림이 나와 되살리기·되돌리기 모두에 맞는 문구로 바꿈
    expect(await screen.findByText(`다른 카드가 이미 쓰는 값이라 비웠습니다: ${a.title}(상품 ID, 링크)`)).toBeTruthy();
    const back = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.id === a.id)!;
    expect([back.productId, back.link]).toEqual(['', '']);
  });

  it('실행 취소 요청이 도는 사이 기록한 변경은 스택에서 사라지지 않는다', async () => {
    const gate = gatedSleep();
    renderShell('seed=42', { ...FAST_API, sleep: gate.sleep });
    await screen.findByRole('table', { name: LIST });
    const [a, b] = tileIds('auto') as string[];
    setCollabInRow(a, '진행');
    await waitFor(() => expect(tileIds('curated')).toContain(a));
    gate.hold();
    fireEvent.click(undoButton());
    await waitFor(() => expect(gate.isHeld()).toBe(true));
    setCollabInRow(b, '진행');
    await waitFor(() => expect(tileIds('curated')).toContain(b));
    gate.open();
    await waitFor(() => expect(tileIds('auto')).toContain(a));
    expect(await screen.findByText('실행 취소: 카드 수정')).toBeTruthy();
    // b 를 기록하며 비운 다시 실행 목록에 a 를 되살리지 않는다(다시 실행이 b 보다 나중 변경을 덮지 않게).
    expect(redoButton().disabled).toBe(true);
    // b 의 변경이 남아 있어 한 번 더 실행 취소할 수 있고, 그러면 b 가 돌아온다.
    await waitFor(() => expect(undoButton().disabled).toBe(false));
    fireEvent.click(undoButton());
    await waitFor(() => expect(tileIds('auto')).toContain(b));
  });

  it('응답 직후 다시 그리기 전에 한 번 더 눌러도 같은 작업을 다시 보내지 않는다(최신 스택을 읽는다)', async () => {
    const gate = gatedSleep();
    const applies: unknown[] = [];
    let lastApply: Promise<unknown> = Promise.resolve();
    renderShell('seed=42', { ...FAST_API, sleep: gate.sleep }, (spec, body, p) => {
      if (spec === `POST ${API}/cards/apply`) {
        applies.push(body);
        lastApply = p;
      }
    });
    await screen.findByRole('table', { name: LIST });
    const a = tileIds('auto')[0]!;
    setCollabInRow(a, '진행');
    await waitFor(() => expect(tileIds('curated')).toContain(a));
    gate.hold();
    fireEvent.click(undoButton());
    await waitFor(() => expect(gate.isHeld()).toBe(true));
    // 응답 처리와 두 번째 누르기를 한 act 안에 둔다. act 가 끝날 때까지 React 는 다시 그리지 않아,
    // 두 번째 누르기는 응답 전 화면(버튼 켜짐, 그때의 클릭 핸들러)에서 일어난다. 실제 브라우저에서 응답 직후 빠르게 누른 경우와 같다.
    await act(async () => {
      gate.open();
      await lastApply;
      for (let i = 0; i < 20; i++) await Promise.resolve();
      expect(undoButton().disabled).toBe(false);
      fireEvent.click(undoButton());
    });
    await waitFor(() => expect(undoButton().disabled).toBe(true));
    expect(applies).toHaveLength(1);
  });

  it('실행 취소 요청이 도는 동안 두 번 눌러도 요청은 하나, 버튼은 aria-disabled', async () => {
    const gate = gatedSleep();
    const applies: unknown[] = [];
    renderShell('seed=42', { ...FAST_API, sleep: gate.sleep }, (spec, body) => {
      if (spec === `POST ${API}/cards/apply`) applies.push(body);
    });
    await screen.findByRole('table', { name: LIST });
    const [a, b] = tileIds('auto') as string[];
    setCollabInRow(a, '진행');
    await waitFor(() => expect(tileIds('curated')).toContain(a));
    setCollabInRow(b, '진행');
    await waitFor(() => expect(tileIds('curated')).toContain(b));
    gate.hold();
    fireEvent.click(undoButton());
    await waitFor(() => expect(gate.isHeld()).toBe(true));
    expect(undoButton().getAttribute('aria-disabled')).toBe('true');
    expect(redoButton().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(undoButton());
    expect(applies).toHaveLength(1);
    gate.open();
    await waitFor(() => expect(tileIds('auto')).toContain(b));
    await waitFor(() => expect(undoButton().getAttribute('aria-disabled')).toBeNull());
    expect(applies).toHaveLength(1);
    expect(tileIds('curated')).toContain(a);
  });
});

describe('Launch Calendar 앱: 일괄 변경과 칸 오류', () => {
  /** 두 줄을 골라 담당을 owner 로 일괄 변경한다. */
  function bulkOwner(ids: string[], owner: string) {
    for (const id of ids) fireEvent.click(within(rowOf(id)).getByRole('checkbox', { name: /^선택: / }));
    fireEvent.change(screen.getByRole('combobox', { name: '담당 일괄 변경' }), { target: { value: owner } });
    fireEvent.click(screen.getByRole('button', { name: '담당 바꾸기' }));
  }

  it('일괄 변경 알림의 장수는 실제로 바뀐 카드 수다', async () => {
    const { world, call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const { cards, managers } = await call<BoardData>(`GET ${API}/board`);
    const [x, y] = cards;
    const target = managers.find((m) => m !== x.owner && m !== y.owner)!;
    // y 는 미리 같은 담당으로 맞춰 둔다(실행 취소 기록 밖).
    await call(`PATCH ${API}/cards/${y.id}`, { owner: target });
    act(() => world.current!.refresh());
    await waitFor(() => expect(within(rowOf(y.id)).getByRole('button', { name: /^담당 고치기: / }).textContent).toBe(target));
    bulkOwner([x.id, y.id], target);
    expect(await screen.findByText('카드 1장을 바꿨습니다.')).toBeTruthy();
  });

  it('일괄 변경으로 바뀐 카드가 없으면 바뀐 내용 없음을 알리고 실행 취소 기록을 남기지 않는다', async () => {
    const { world, call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const { cards, managers } = await call<BoardData>(`GET ${API}/board`);
    const [x, y] = cards;
    const target = managers[0];
    for (const c of [x, y]) await call(`PATCH ${API}/cards/${c.id}`, { owner: target });
    act(() => world.current!.refresh());
    await waitFor(() => expect(within(rowOf(x.id)).getByRole('button', { name: /^담당 고치기: / }).textContent).toBe(target));
    await waitFor(() => expect(within(rowOf(y.id)).getByRole('button', { name: /^담당 고치기: / }).textContent).toBe(target));
    bulkOwner([x.id, y.id], target);
    expect(await screen.findByText('일괄 변경: 바뀐 내용 없음')).toBeTruthy();
    expect(screen.queryByText(/^카드 \d+장을 바꿨습니다\.$/)).toBeNull();
    expect(undoButton().disabled).toBe(true);
  });

  it('칸 바로 고치기가 입력 오류로 실패하면 필드 오류 문구를 알린다', async () => {
    const { world, call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const card = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.date !== '')!;
    await call(`PATCH ${API}/cards/${card.id}`, { earlyDate: card.date });
    act(() => world.current!.refresh());
    await waitFor(() => expect(rowOf(card.id)).toBeTruthy());
    fireEvent.click(within(rowOf(card.id)).getByRole('button', { name: /^공개 예정일 고치기: / }));
    const input = within(rowOf(card.id)).getByLabelText(/^공개 예정일 고치기: /) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2000-01-01' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('요청이 실패했습니다: 선공개 시작일은 공개 예정일보다 늦을 수 없습니다.')).toBeTruthy();
  });
});

describe('Launch Calendar 앱: 포커스와 리스트 조건', () => {
  it('배지로 협업 상태를 바꿔 카드가 다른 구간으로 옮기면 포커스는 옮긴 카드의 같은 배지로 간다', async () => {
    renderDemo();
    await screen.findByRole('table', { name: LIST });
    const id = tileIds('auto')[0]!;
    const badge = within(tileOf('auto', id)!).getByRole('button', { name: /^협업 상태 바꾸기: / });
    badge.focus();
    fireEvent.click(badge);
    fireEvent.click(screen.getByRole('menuitemradio', { name: '진행' }));
    await waitFor(() => expect(tileIds('curated')).toContain(id));
    await waitFor(() =>
      expect(document.activeElement).toBe(within(tileOf('curated', id)!).getByRole('button', { name: /^협업 상태 바꾸기: / })),
    );
  });

  it('날짜를 고쳐 리스트 순서가 바뀌면 포커스는 그 카드의 같은 칸으로 간다', async () => {
    renderDemo();
    await screen.findByRole('table', { name: LIST });
    const first = rows()[0];
    const id = first.getAttribute('data-card-id')!;
    fireEvent.click(within(first).getByRole('button', { name: /^공개 예정일 고치기: / }));
    const input = within(rowOf(id)).getByLabelText(/^공개 예정일 고치기: /) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2099-12-31' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // 날짜 미정 카드는 맨 뒤라, 고친 카드는 날짜 있는 카드의 끝으로 옮긴다.
    // jsdom 은 옮긴 줄의 포커스를 잃지 않아 여기서는 끝 상태만 본다. 포커스를 잃는 브라우저 경로는 E2E 가 본다.
    await waitFor(() => expect(rows().findIndex((r) => r.getAttribute('data-card-id') === id)).toBeGreaterThan(0));
    await waitFor(() => expect(document.activeElement).toBe(within(rowOf(id)).getByRole('button', { name: /^공개 예정일 고치기: / })));
  });

  it('바꾼 카드가 칩 조건에서 빠져 보이지 않으면 포커스는 리스트 제목으로 간다', async () => {
    renderDemo('seed=42&chip=undecided');
    await screen.findByRole('table', { name: LIST });
    const id = rows()[0].getAttribute('data-card-id')!;
    setCollabInRow(id, '진행');
    await waitFor(() => expect(rows().some((r) => r.getAttribute('data-card-id') === id)).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: '리스트' })));
  });

  it('필드 선택지를 줄이면 없어진 선택지로 건 리스트 조건을 뺀다', async () => {
    let lastBoard: Promise<unknown> = Promise.resolve();
    const { world, call } = renderShell('seed=42', FAST_API, (spec, _body, p) => {
      if (spec === `GET ${API}/board`) lastBoard = p;
    });
    await screen.findByRole('table', { name: LIST });
    fireEvent.click(screen.getByRole('button', { name: 'Platform 열 메뉴' }));
    const input = screen.getByRole('combobox', { name: 'Platform 값 거르기' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    const chip = await screen.findByRole('button', { name: /^조건 지우기: Platform: / });
    const picked = /^조건 지우기: Platform: (.+)$/.exec(chip.getAttribute('aria-label') ?? '')![1];
    await waitFor(() => expect(rows().length).toBeLessThan(40));
    const field = (await call<BoardData>(`GET ${API}/board`)).fields[0];
    await call(`PATCH ${API}/fields/${field.id}`, { options: field.options.filter((o) => o !== picked) });
    act(() => world.current!.refresh());
    await waitFor(() => expect(screen.queryByRole('button', { name: /^조건 지우기: Platform: / })).toBeNull());
    expect(rows()).toHaveLength(40);
    // 선택지를 되돌려도 빠진 조건은 되살아나지 않는다(저장한 조건도 맞춰 두었다).
    await call(`PATCH ${API}/fields/${field.id}`, { options: field.options });
    act(() => world.current!.refresh());
    // 앱이 다시 읽은 보드(선택지가 돌아온 필드)를 그릴 때까지 기다린다.
    await act(async () => {
      await lastBoard;
    });
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /^조건 지우기: Platform: / })).toBeNull();
    expect(rows()).toHaveLength(40);
  });

  it('바꾼 카드를 다시 읽는 사이 사용자가 다른 곳에 포커스를 두면 옮기지 않는다', async () => {
    const gate = gatedSleep();
    renderShell('seed=42', { ...FAST_API, sleep: gate.sleep });
    await screen.findByRole('table', { name: LIST });
    const id = tileIds('auto')[0]!;
    // 바꾸기(PATCH)는 보내고, 이어지는 보드 다시 읽기만 붙잡는다.
    gate.hold(1);
    setCollabInRow(id, '진행');
    await waitFor(() => expect(gate.isHeld()).toBe(true));
    const newCard = screen.getByRole('button', { name: '새 카드' });
    newCard.focus();
    gate.open();
    await waitFor(() => expect(tileIds('curated')).toContain(id));
    await act(async () => {});
    expect(document.activeElement).toBe(newCard);
  });

  it('좁은 화면: 서랍에서 페이지를 고르면 서랍이 닫히고 포커스는 새 페이지 제목으로 간다', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      renderDemo();
      await screen.findByRole('table', { name: LIST });
      const toggle = screen.getByRole('button', { name: '메뉴 펼치기' });
      fireEvent.click(toggle);
      const link = within(screen.getByRole('navigation', { name: '출시 캘린더 메뉴' })).getByRole('button', { name: '할 일' });
      link.focus();
      fireEvent.click(link);
      await waitFor(() => expect(screen.getByRole('button', { name: '메뉴 펼치기' }).getAttribute('aria-expanded')).toBe('false'));
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: '할 일' })));
    } finally {
      window.matchMedia = original;
    }
  });

  it('카드 상세의 담당은 리스트와 같은 담당자 목록에서 고른다', async () => {
    const { call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const { managers } = await call<BoardData>(`GET ${API}/board`);
    fireEvent.click(screen.getByRole('button', { name: '새 카드' }));
    const dialog = await screen.findByRole('dialog', { name: '새 카드' });
    const owner = within(dialog).getByLabelText('담당') as HTMLSelectElement;
    expect(owner.tagName).toBe('SELECT');
    expect([...owner.options].map((o) => o.textContent)).toEqual(['미지정', ...managers]);
  });
});

describe('Launch Calendar 앱: 화면에서 한 작업의 실행 취소', () => {
  const cardOf = async (call: <T>(spec: string, body?: unknown) => Promise<T>, id: string) =>
    (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.id === id);

  it('기존 카드를 대화상자에서 저장한 뒤 실행 취소하면 값이 돌아온다', async () => {
    const { call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const card = (await call<BoardData>(`GET ${API}/board`)).cards[0];
    fireEvent.click(within(rowOf(card.id)).getByRole('button', { name: card.title }));
    const dialog = await screen.findByRole('dialog', { name: `카드 상세: ${card.title}` });
    fireEvent.change(within(dialog).getByLabelText('파트너'), { target: { value: 'Studio Sample-99' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했습니다.')).toBeTruthy();
    expect((await cardOf(call, card.id))?.partner).toBe('Studio Sample-99');
    await waitFor(() => expect(undoButton().disabled).toBe(false));
    fireEvent.click(undoButton());
    expect(await screen.findByText('실행 취소: 카드 수정')).toBeTruthy();
    expect((await cardOf(call, card.id))?.partner).toBe(card.partner);
  });

  it('AI 점수의 이 등급 적용을 실행 취소하면 내부 등급이 돌아온다', async () => {
    const { call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    let target: { card: (typeof cards)[number]; grade: string } | null = null;
    for (const c of cards) {
      const r = await call<ScoreResult>(`POST ${API}/cards/${c.id}/score`);
      if (r.grade !== c.grade) {
        target = { card: c, grade: r.grade };
        break;
      }
    }
    expect(target).not.toBeNull();
    const { card, grade } = target!;
    fireEvent.click(within(rowOf(card.id)).getByRole('button', { name: card.title }));
    const dialog = await screen.findByRole('dialog', { name: `카드 상세: ${card.title}` });
    fireEvent.click(within(dialog).getByRole('tab', { name: 'AI 점수' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '점수 계산' }));
    const apply = await within(dialog).findByRole('button', { name: '이 등급 적용' });
    await waitFor(() => expect(apply.getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(apply);
    await waitFor(async () => expect((await cardOf(call, card.id))?.grade).toBe(grade));
    await waitFor(() => expect(undoButton().disabled).toBe(false));
    fireEvent.click(undoButton());
    expect(await screen.findByText('실행 취소: 카드 수정')).toBeTruthy();
    expect((await cardOf(call, card.id))?.grade).toBe(card.grade);
  });

  it('리스트에서 고른 카드 두 장을 지운 뒤 실행 취소하면 두 장이 돌아온다', async () => {
    renderShell();
    await screen.findByRole('table', { name: LIST });
    const [a, b] = rows().map((r) => r.getAttribute('data-card-id')!);
    for (const id of [a, b]) fireEvent.click(within(rowOf(id)).getByRole('checkbox', { name: /^선택: / }));
    fireEvent.click(screen.getByRole('button', { name: '선택 삭제' }));
    await waitFor(() => expect(rows()).toHaveLength(38));
    expect(await screen.findByText('카드 2장을 지웠습니다. 실행 취소로 되돌릴 수 있습니다.')).toBeTruthy();
    fireEvent.click(undoButton());
    await waitFor(() => expect(rows()).toHaveLength(40));
    expect(await screen.findByText('실행 취소: 카드 삭제')).toBeTruthy();
    expect(rows().map((r) => r.getAttribute('data-card-id'))).toEqual(expect.arrayContaining([a, b]));
  });
});

describe('Launch Calendar 앱: 키보드 이동', () => {
  it('보기 제목 다음의 건너뛰기 버튼은 리스트 도구보다 앞에 있고, 카드 패널 제목으로 포커스를 옮긴다', async () => {
    renderDemo();
    await screen.findByRole('table', { name: LIST });
    const skip = screen.getByRole('button', { name: '카드 패널로 건너뛰기' });
    const toolbar = screen.getByRole('group', { name: '리스트 도구' });
    expect(skip.compareDocumentPosition(toolbar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(skip);
    const heading = within(screen.getByRole('region', { name: '카드 패널' })).getByRole('heading', { level: 2 });
    expect(document.activeElement).toBe(heading);
  });

  it('좁은 화면 서랍: 열린 동안 본문은 inert, Esc 로 닫으면 펼치기 버튼으로 포커스가 돌아오고 inert 가 풀린다', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      renderDemo();
      await screen.findByRole('table', { name: LIST });
      const main = document.querySelector<HTMLElement>('.lc-main')!;
      expect(main.hasAttribute('inert')).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: '메뉴 펼치기' }));
      expect(main.hasAttribute('inert')).toBe(true);
      const link = within(screen.getByRole('navigation', { name: '출시 캘린더 메뉴' })).getByRole('button', { name: '할 일' });
      link.focus();
      fireEvent.keyDown(link, { key: 'Escape' });
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '메뉴 펼치기' })));
      expect(main.hasAttribute('inert')).toBe(false);
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('Launch Calendar 앱: 고유 키(상품 ID·링크)', () => {
  it('되돌릴 키를 다른 카드가 쓰게 되어 키만 비웠으면(바뀐 카드 0장) 비운 키 알림만 보인다', async () => {
    const { world, call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const card = (await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.productId !== '')!;
    fireEvent.click(within(rowOf(card.id)).getByRole('button', { name: card.title }));
    const dialog = await screen.findByRole('dialog', { name: `카드 상세: ${card.title}` });
    fireEvent.change(within(dialog).getByLabelText('상품 ID'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했습니다.')).toBeTruthy();
    await waitFor(() => expect(undoButton().disabled).toBe(false));
    // 실행 취소 기록 밖에서 다른 카드가 그 상품 ID 를 쓰게 한다.
    await call(`POST ${API}/cards`, { title: 'Project Sample 78', productId: card.productId });
    act(() => world.current!.refresh());
    await waitFor(() => expect(rows()).toHaveLength(41));
    fireEvent.click(undoButton());
    expect(await screen.findByText(`다른 카드가 이미 쓰는 값이라 비웠습니다: ${card.title}(상품 ID)`)).toBeTruthy();
    expect(screen.queryByText('실행 취소: 카드 수정 (바뀐 내용 없음)')).toBeNull();
    expect(screen.queryByText('실행 취소: 카드 수정')).toBeNull();
    expect((await call<BoardData>(`GET ${API}/board`)).cards.find((c) => c.id === card.id)?.productId).toBe('');
  });

  it('대화상자에서 다른 카드의 상품 ID 를 넣으면 그 칸 옆에 다른 카드가 쓰는 값이라고 보인다', async () => {
    const { call } = renderShell();
    await screen.findByRole('table', { name: LIST });
    const [x, y] = (await call<BoardData>(`GET ${API}/board`)).cards.filter((c) => c.productId !== '');
    fireEvent.click(within(rowOf(x.id)).getByRole('button', { name: x.title }));
    const dialog = await screen.findByRole('dialog', { name: `카드 상세: ${x.title}` });
    const input = within(dialog).getByLabelText('상품 ID');
    fireEvent.change(input, { target: { value: y.productId } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(input.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toBe('다른 카드가 이미 쓰는 값입니다.');
  });
});
