// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callApi } from '@shared/demo-kit/callApi';
import { DemoProvider, useDemoWorld, type DemoWorldValue } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { ToastProvider } from '@shared/components/Toast';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore } from '@shared/mock-api/store';
import { API, LC_ID, type BoardData } from '../domain';
import { createLaunchCalendarLLM, registerLaunchCalendar } from '../handlers';
import manifest from '../manifest.json';
import type { FieldsPageProps } from '../src/FieldsPage';
import { LaunchCalendarApp } from '../src/LaunchCalendarApp';
import { NO_FILTERS } from '../src/listModel';
import type { ListViewProps } from '../src/ListView';
import type { MonthViewProps } from '../src/MonthView';
import type { SyncStatusPageProps } from '../src/SyncStatusPage';
import { FAST_API, FAST_LLM } from './helpers';

// 앱이 페이지 부품에 넘기는 값만 본다. 부품 자체의 동작은 각 부품 테스트가 확인한다.
const seen = vi.hoisted(() => ({ fields: [] as unknown[], sync: [] as unknown[], month: [] as unknown[], list: [] as unknown[] }));
vi.mock('../src/ListView', () => ({
  ListView: (p: unknown) => {
    seen.list.push(p);
    return <p>list view</p>;
  },
}));
vi.mock('../src/FieldsPage', () => ({
  FieldsPage: (p: unknown) => {
    seen.fields.push(p);
    return <p>fields page</p>;
  },
}));
vi.mock('../src/SyncStatusPage', () => ({
  SyncStatusPage: (p: unknown) => {
    seen.sync.push(p);
    return <p>sync page</p>;
  },
}));
vi.mock('../src/MonthView', () => ({
  MonthView: (p: unknown) => {
    seen.month.push(p);
    return <p>month view</p>;
  },
}));
const last = <T,>(list: unknown[]) => list[list.length - 1] as T;

function Probes({ world, go }: { world: { current: DemoWorldValue | null }; go: { current: (to: string) => void } }) {
  world.current = useDemoWorld();
  const navigate = useNavigate();
  go.current = (to) => navigate(to);
  return null;
}

function renderShell(query: string) {
  const world: { current: DemoWorldValue | null } = { current: null };
  const go: { current: (to: string) => void } = { current: () => {} };
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/launch-calendar?${query}`]}>
        <DemoShell
          demoId={LC_ID}
          store={createMemoryStore()}
          apiOptions={FAST_API}
          workflow={manifest.workflow}
          register={(api, { seed }) => registerLaunchCalendar(api, { llm: createLaunchCalendarLLM(seed, FAST_LLM) })}
        >
          <LaunchCalendarApp />
          <Probes world={world} go={go} />
        </DemoShell>
      </MemoryRouter>
    </I18nProvider>,
  );
  return { world, go };
}

beforeEach(() => {
  seen.fields.length = 0;
  seen.sync.length = 0;
  seen.month.length = 0;
  seen.list.length = 0;
});
afterEach(() => localStorage.clear());

describe('Launch Calendar 앱: 페이지 부품에 넘기는 값', () => {
  it('필드 관리에는 종류로 거르지 않은 전체 카드를 넘긴다', async () => {
    renderShell('seed=42&kind=update&page=fields');
    await screen.findByText('fields page');
    await waitFor(() => expect(last<FieldsPageProps>(seen.fields).cards).toHaveLength(40));
    expect(last<FieldsPageProps>(seen.fields).cards.filter((c) => c.kind === 'update')).toHaveLength(10);
  });

  it('동기화 현황: worldKey 는 API 인스턴스, reloadKey 는 보드 버전, partners 는 보드 파트너', async () => {
    const { world, go } = renderShell('seed=42&page=sync');
    await screen.findByText('sync page');
    const board = await callApi<BoardData>(world.current!.api, `GET ${API}/board`);
    const props = () => last<SyncStatusPageProps>(seen.sync);
    await waitFor(() => expect(props().cards).toHaveLength(40));
    const firstApi = world.current!.api;
    expect(props().worldKey).toBe(firstApi);
    expect(props().reloadKey).toBe(world.current!.version);
    expect(props().partners).toEqual(board.partners);
    expect(board.partners.length).toBeGreaterThan(0);

    // 보드를 다시 읽으면 reloadKey 만 바뀐다.
    const before = world.current!.version;
    act(() => world.current!.refresh());
    await waitFor(() => expect(props().reloadKey).toBe(before + 1));
    expect(props().worldKey).toBe(firstApi);

    // 시드가 바뀌면 새 API 인스턴스가 worldKey 다.
    act(() => go.current('/demo/launch-calendar?seed=7&page=sync'));
    await waitFor(() => expect(world.current!.api).not.toBe(firstApi));
    await waitFor(() => expect(props().worldKey).toBe(world.current!.api));
  });

  it('월 보기에는 worldKey 로 API 인스턴스를 넘긴다', async () => {
    const { world } = renderShell('seed=42&view=month');
    await screen.findByText('month view');
    await waitFor(() => expect(last<MonthViewProps>(seen.month).cards).toHaveLength(40));
    expect(last<MonthViewProps>(seen.month).worldKey).toBe(world.current!.api);
  });
});

describe('Launch Calendar 앱: 리스트 조건', () => {
  const listProps = () => last<ListViewProps>(seen.list);
  const views = () => screen.getByRole('group', { name: '보기' });
  const NOTE = /^리스트 조건 \d+개가 이 보기에도 적용되어 있습니다\.$/;

  it('통계 보기의 조건 안내: 건수를 보이고, 모두 지우면 안내가 사라지고 포커스는 보기 제목으로 간다', async () => {
    renderShell('seed=42');
    await screen.findByText('list view');
    act(() => listProps().onFilters({ ...NO_FILTERS, search: 'Project', period: { from: '2026-01-01', to: '2026-12-31' } }));
    // 리스트 보기에서는 리스트가 조건을 직접 보이므로 안내가 없다.
    expect(screen.queryByText(NOTE)).toBeNull();
    fireEvent.click(within(views()).getByRole('button', { name: '통계' }));
    const note = await screen.findByText('리스트 조건 2개가 이 보기에도 적용되어 있습니다.');
    const clear = within(note.parentElement!).getByRole('button', { name: '조건 모두 지우기' });
    clear.focus();
    fireEvent.click(clear);
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '통계' }));
    fireEvent.click(within(views()).getByRole('button', { name: '리스트' }));
    await waitFor(() => expect(listProps().filters).toEqual(NO_FILTERS));
  });

  it('월 보기에도 조건 안내가 보이고, 거른 카드만 넘긴다', async () => {
    renderShell('seed=42');
    await screen.findByText('list view');
    act(() => listProps().onFilters({ ...NO_FILTERS, search: 'no such card zz' }));
    fireEvent.click(within(views()).getByRole('button', { name: '월 캘린더' }));
    expect(await screen.findByText('리스트 조건 1개가 이 보기에도 적용되어 있습니다.')).toBeTruthy();
    await waitFor(() => expect(last<MonthViewProps>(seen.month).cards).toHaveLength(0));
  });

  it('시드가 바뀌면 리스트 조건도 비운다', async () => {
    // DemoShell 은 세계가 바뀌는 동안 본문을 내렸다 다시 올려 상태가 저절로 비워진다.
    // 앱 자체의 비우기를 보려고 본문을 내리지 않는 DemoProvider 에 바로 둔다.
    const world: { current: DemoWorldValue | null } = { current: null };
    const go: { current: (to: string) => void } = { current: () => {} };
    const store = createMemoryStore();
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/demo/launch-calendar?seed=42']}>
          <DemoProvider
            demoId={LC_ID}
            store={store}
            apiOptions={FAST_API}
            register={(api, { seed }) => registerLaunchCalendar(api, { llm: createLaunchCalendarLLM(seed, FAST_LLM) })}
          >
            <ToastProvider>
              <LaunchCalendarApp />
            </ToastProvider>
            <Probes world={world} go={go} />
          </DemoProvider>
        </MemoryRouter>
      </I18nProvider>,
    );
    await screen.findByText('list view');
    act(() => listProps().onFilters({ ...NO_FILTERS, search: 'Project' }));
    expect(listProps().filters.search).toBe('Project');
    const firstApi = world.current!.api;
    act(() => go.current('/demo/launch-calendar?seed=7'));
    await waitFor(() => expect(world.current!.api).not.toBe(firstApi));
    await waitFor(() => expect(listProps().board.cards.length).toBeGreaterThan(0));
    await waitFor(() => expect(listProps().filters).toEqual(NO_FILTERS));
  });

  it('리스트가 넘긴 조건도 지금 필드에 맞춘다: 없는 선택지 조건은 받지 않아, 나중에 그 선택지가 생겨도 되살아나지 않는다', async () => {
    const { world } = renderShell('seed=42');
    await screen.findByText('list view');
    const field = listProps().board.fields[0];
    const key = `custom:${field.id}`;
    act(() => listProps().onFilters({ ...NO_FILTERS, values: { [key]: ['Option Z'] } }));
    expect(listProps().filters.values[key]).toBeUndefined();
    await callApi(world.current!.api, `PATCH ${API}/fields/${field.id}`, { options: [...field.options, 'Option Z'] });
    act(() => world.current!.refresh());
    await waitFor(() => expect(listProps().board.fields[0].options).toContain('Option Z'));
    expect(listProps().filters.values[key]).toBeUndefined();
  });
});
