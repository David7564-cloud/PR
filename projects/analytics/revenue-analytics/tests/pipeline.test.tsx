// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import { STATE_KEY, type RaState } from '../domain';
import { registerRevenueAnalytics } from '../handlers';
import manifest from '../manifest.json';
import { Pipeline, readFileText } from '../src/Pipeline';
import { usePipelineRunner } from '../src/usePipelineRunner';
import { CSV_HEADER, FAST_API, gatedSleep, NOW } from './helpers';

function PipelineHost() {
  return <Pipeline runner={usePipelineRunner()} />;
}

function renderPipeline(opts: { store?: KeyValueStore; sleep?: () => Promise<void> } = {}) {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={['/demo/revenue-analytics?seed=42']}>
        <DemoShell
          demoId="revenue-analytics"
          register={(api) => registerRevenueAnalytics(api, { now: () => NOW })}
          store={opts.store ?? createMemoryStore()}
          apiOptions={{ ...FAST_API, ...(opts.sleep ? { sleep: opts.sleep } : {}) }}
          workflow={manifest.workflow}
        >
          <PipelineHost />
        </DemoShell>
      </MemoryRouter>
    </I18nProvider>,
  );
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ONE = `${CSV_HEADER}\r\n2026-06-24,ttl-001,ch-dom,pm-card,100,5,5,0\r\n`;
const upload = (text: string, name = 'one.csv') =>
  fireEvent.change(screen.getByLabelText('CSV 파일 선택'), { target: { files: [new File([text], name, { type: 'text/csv' })] } });
const history = async () => screen.findByRole('table', { name: '적재 이력' });

afterEach(() => vi.restoreAllMocks());

describe('Pipeline', () => {
  it('readFileText 는 브라우저 안에서 파일 글자를 읽는다', async () => {
    expect(await readFileText(new File(['a,b'], 'x.csv'))).toBe('a,b');
  });
  it('업로드 → 문제 없는 검증 보고서 → 적재 → 이력', async () => {
    renderPipeline();
    expect(within(await history()).getByText('초기 적재')).toBeTruthy();
    upload(`${CSV_HEADER}\r\n2026-06-24,ttl-001,ch-dom,pm-card,100,5,5,0\r\n`);
    const card = await screen.findByTestId('ra-validation');
    expect(within(card).getByRole('heading', { name: '검증 보고서 · one.csv' })).toBeTruthy();
    expect(within(card).getByTestId('ra-validation-summary').textContent).toBe('전체 1행 중 적재 가능 1행 · 날짜 2026-06-24 ~ 2026-06-24');
    expect(within(card).getByTestId('ra-count-malformed').getAttribute('data-count')).toBe('0');
    expect(within(card).getByText('문제가 없습니다.')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: '적재 (1행)' }));
    expect(await screen.findByText('1행을 적재했습니다. 기준일 2026-06-24')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('ra-validation')).toBeNull());
    expect(within(await history()).getByText('one.csv')).toBeTruthy();
    expect(within(await history()).getByText('CSV 업로드')).toBeTruthy();
  });
  it('모든 행이 문제면 적재 버튼이 꺼지고, 문제 행 목록과 취소', async () => {
    renderPipeline();
    await history();
    upload(`${CSV_HEADER}\r\n2026-06-24,ttl-999,ch-dom,pm-card,1,1,1,0\r\n`, 'bad.csv');
    const card = await screen.findByTestId('ra-validation');
    expect(within(card).getByTestId('ra-count-malformed').getAttribute('data-count')).toBe('1');
    expect(within(within(card).getByRole('table', { name: '문제 행 목록' })).getByText('모르는 콘텐츠 id')).toBeTruthy();
    expect((within(card).getByRole('button', { name: '적재 (0행)' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(card).getByRole('button', { name: '취소' }));
    expect(await screen.findByText('검증 결과를 취소했습니다.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('ra-validation')).toBeNull());
  });
  it('필요한 열이 없으면 파일 오류', async () => {
    renderPipeline();
    await history();
    upload('date,amount\r\n2026-06-24,1\r\n', 'cols.csv');
    expect((await screen.findByTestId('ra-file-error')).textContent).toBe('필요한 열이 없습니다: content_id, channel_id, payment_id, units, buyers, cancel_amount');
  });
  it('샘플 CSV 다운로드', async () => {
    renderPipeline();
    await history();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:test' });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => {} });
    let name = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      name = this.download;
    });
    fireEvent.click(screen.getByRole('button', { name: '샘플 CSV 다운로드' }));
    expect(await screen.findByText('샘플 CSV 를 내려받았습니다.')).toBeTruthy();
    expect(name).toBe('revenue-analytics-sample-seed-42.csv');
  });
});

describe('Pipeline 접근성·중복 처리', () => {
  it('검증이 끝나면 보고서 제목으로 포커스가 가고, 처리 중임을 숨은 status 영역에 알린다(결과는 토스트)', async () => {
    renderPipeline();
    await history();
    const live = screen.getByTestId('ra-pipeline-live');
    expect(live.getAttribute('role')).toBe('status');
    upload(`${CSV_HEADER}\r\n2026-06-24,ttl-001,ch-dom,pm-card,100,5,5,0\r\n`);
    expect(live.textContent).toBe('처리 중…');
    const heading = await screen.findByRole('heading', { name: '검증 보고서 · one.csv' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(live.textContent).toBe('');
  });
  it('적재를 빠르게 두 번 눌러도 한 번만 처리하고, 처리 중 버튼은 aria-disabled 로 포커스를 지킨다', async () => {
    renderPipeline();
    await history();
    upload(`${CSV_HEADER}\r\n2026-06-24,ttl-001,ch-dom,pm-card,100,5,5,0\r\n`);
    const card = await screen.findByTestId('ra-validation');
    const load = within(card).getByRole('button', { name: '적재 (1행)' }) as HTMLButtonElement;
    load.focus();
    fireEvent.click(load);
    expect(load.getAttribute('aria-disabled')).toBe('true');
    expect(load.disabled).toBe(false);
    fireEvent.click(load);
    expect(await screen.findByText('1행을 적재했습니다. 기준일 2026-06-24')).toBeTruthy();
    expect(screen.queryByText(/요청이 실패했습니다/)).toBeNull();
    await waitFor(() => expect(within(screen.getByRole('table', { name: '적재 이력' })).getAllByText('CSV 업로드')).toHaveLength(1));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('CSV 파일 선택')));
  });

  it('적재·취소가 성공하면 다시 읽기를 기다리지 않고 소비된 검증 카드를 바로 숨긴다(다시 누를 수 없음)', async () => {
    const gated = gatedSleep();
    renderPipeline({ sleep: gated.sleep });
    await history();
    upload(ONE);
    const card = await screen.findByTestId('ra-validation');
    // 적재 요청은 통과시키고, 뒤따르는 이력 다시 읽기만 붙잡는다.
    gated.hold(1);
    fireEvent.click(within(card).getByRole('button', { name: '적재 (1행)' }));
    expect(await screen.findByText('1행을 적재했습니다. 기준일 2026-06-24')).toBeTruthy();
    await waitFor(() => expect(gated.isHeld()).toBe(true));
    expect(screen.queryByTestId('ra-validation')).toBeNull();
    gated.open();
    expect(within(await history()).getByText('one.csv')).toBeTruthy();
  });
  it('처리 중에 고른 파일은 버리지 않고 알린 뒤 선택을 비운다', async () => {
    const gated = gatedSleep();
    renderPipeline({ sleep: gated.sleep });
    await history();
    gated.hold();
    upload(ONE);
    await waitFor(() => expect(gated.isHeld()).toBe(true));
    upload(ONE, 'second.csv');
    expect(await screen.findByText('앞선 처리가 끝나지 않아 second.csv 를 받지 않았습니다. 끝난 뒤 다시 선택하세요.')).toBeTruthy();
    expect((screen.getByLabelText('CSV 파일 선택') as HTMLInputElement).value).toBe('');
    gated.open();
    expect(await screen.findByRole('heading', { name: '검증 보고서 · one.csv' })).toBeTruthy();
  });
  it('적재가 처리 중일 때 시드를 바꾸면 늦은 응답은 알리지 않고 새 세계를 건드리지 않는다', async () => {
    const gated = gatedSleep();
    const store = createMemoryStore();
    renderPipeline({ store, sleep: gated.sleep });
    await history();
    upload(ONE);
    const card = await screen.findByTestId('ra-validation');
    gated.hold();
    fireEvent.click(within(card).getByRole('button', { name: '적재 (1행)' }));
    await waitFor(() => expect(gated.isHeld()).toBe(true));
    const seed = screen.getByLabelText('시드');
    fireEvent.change(seed, { target: { value: '9' } });
    fireEvent.keyDown(seed, { key: 'Enter' });
    await waitFor(() => expect(screen.getByRole('note').textContent).toContain('seed 9'));
    expect(within(await history()).getByText('초기 적재')).toBeTruthy();
    expect(screen.queryByTestId('ra-validation')).toBeNull();
    gated.open();
    await wait(50);
    expect(screen.queryByText(/적재했습니다/)).toBeNull();
    expect(screen.queryByText(/요청이 실패했습니다/)).toBeNull();
    const saved = await store.get<RaState>(STATE_KEY);
    expect(saved?.seed).toBe(9);
    expect(saved?.staged).toBeNull();
    expect(within(screen.getByRole('table', { name: '적재 이력' })).queryByText('CSV 업로드')).toBeNull();
  });
});
