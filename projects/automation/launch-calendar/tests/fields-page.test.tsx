// @vitest-environment jsdom
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useApi } from '@shared/demo-kit/useApi';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { MockApiError } from '@shared/mock-api/types';
import { API, MAX_FIELDS, type BoardData } from '../domain';
import type { Call } from '../src/call';
import { FieldsPage } from '../src/FieldsPage';
import { setup } from './api-helpers';

/** 앱처럼 보드를 읽어 필드·카드를 넘기고, onChanged 때 다시 읽는다. */
function Harness({ call, notify }: { call: Call; notify: (m: string, k?: string) => void }) {
  const [tick, setTick] = useState(0);
  const board = useApi(() => call<BoardData>(`GET ${API}/board`), [tick]);
  if (!board.data) return null;
  return <FieldsPage fields={board.data.fields} cards={board.data.cards} call={call} notify={notify} onChanged={() => setTick((n) => n + 1)} />;
}

async function renderPage() {
  const { call } = setup();
  const notify = vi.fn();
  render(
    <I18nProvider>
      <Harness call={call} notify={notify} />
    </I18nProvider>,
  );
  await screen.findByRole('table', { name: '사용자 정의 필드' });
  return { call, notify };
}
const rows = () => screen.queryAllByTestId('lc-field-row');
const countWith = async (call: Call, value: string) => (await call<BoardData>(`GET ${API}/board`)).cards.filter((c) => c.custom['fld-001'] === value).length;

describe('FieldsPage', () => {
  it('기본 필드를 이름·형식·선택지·표시로 보인다', async () => {
    await renderPage();
    expect(rows()).toHaveLength(1);
    expect([...rows()[0].querySelectorAll('th, td')].slice(0, 4).map((c) => c.textContent)).toEqual(['Platform', '선택', 'Mobile, PC, Tablet', '보임']);
  });
  it('필드를 더하면 표에 생기고 토스트로 알린다', async () => {
    const { notify } = await renderPage();
    fireEvent.click(screen.getByRole('button', { name: '필드 추가' }));
    const dialog = await screen.findByRole('dialog', { name: '새 필드' });
    fireEvent.change(within(dialog).getByLabelText('필드 이름'), { target: { value: 'Budget' } });
    fireEvent.change(within(dialog).getByLabelText('형식'), { target: { value: 'number' } });
    expect(within(dialog).queryByLabelText('선택지')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(notify).toHaveBeenCalledWith('필드를 더했습니다: Budget', 'success');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('같은 이름은 칸 옆 오류로 보이고 대화상자를 닫지 않는다', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: '필드 추가' }));
    const dialog = await screen.findByRole('dialog', { name: '새 필드' });
    fireEvent.change(within(dialog).getByLabelText('필드 이름'), { target: { value: 'platform' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    const name = within(dialog).getByLabelText('필드 이름');
    await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(name.getAttribute('aria-describedby') ?? '')?.textContent).toBe('이미 있는 이름입니다.');
    expect(screen.getByRole('dialog', { name: '새 필드' })).toBeTruthy();
  });
  it('선택지를 줄이면 값이 지워질 카드 수를 확인받고, 지운 카드 수를 알리며, 지우면 표가 빈다', async () => {
    const { call, notify } = await renderPage();
    const tablet = await countWith(call, 'Tablet');
    expect(tablet).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '고치기: Platform' }));
    const dialog = await screen.findByRole('dialog', { name: '필드 고치기: Platform' });
    fireEvent.change(within(dialog).getByLabelText('선택지'), { target: { value: 'Mobile, PC' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    const confirm = await within(dialog).findByRole('alert');
    expect(confirm.textContent).toContain(`카드 ${tablet}장`);
    expect(notify).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: '값을 지우고 저장' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(`필드를 고쳤습니다: Platform. 맞지 않는 값이 있던 카드 ${tablet}장에서 값을 지웠습니다.`, 'success'));
    await waitFor(() => expect(rows()[0].textContent).not.toContain('Tablet'));
    const had = (await call<BoardData>(`GET ${API}/board`)).cards.filter((c) => c.custom['fld-001'] !== undefined).length;
    fireEvent.click(screen.getByRole('button', { name: '삭제: Platform' }));
    // 지우기는 확인을 받는다(2026-12-07 리뷰 수정). 옛 흐름은 삭제 버튼을 누르면 바로 지웠다.
    const del = await screen.findByRole('dialog', { name: '필드 지우기: Platform' });
    expect(del.textContent).toContain(`카드 ${had}장`);
    fireEvent.click(within(del).getByRole('button', { name: '필드와 값 지우기' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(`필드를 지웠습니다: Platform. 값이 있던 카드 ${had}장에서 값도 지웠습니다.`, 'success'));
    expect(await screen.findByText('사용자 정의 필드가 없습니다')).toBeTruthy();
  });
  it('선택지 이름을 바꾸면 옛 이름 값을 가진 카드 수로 확인받고, 닫으면 아무것도 바뀌지 않는다', async () => {
    const { call, notify } = await renderPage();
    const pc = await countWith(call, 'PC');
    expect(pc).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '고치기: Platform' }));
    const dialog = await screen.findByRole('dialog', { name: '필드 고치기: Platform' });
    fireEvent.change(within(dialog).getByLabelText('선택지'), { target: { value: 'Mobile, Desktop, Tablet' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(`카드 ${pc}장`);
    // 정의를 다시 고치면 확인은 사라지고, 지울 값이 없으면 바로 저장한다.
    fireEvent.change(within(dialog).getByLabelText('선택지'), { target: { value: 'Mobile, PC, Tablet, Console' } });
    expect(within(dialog).queryByRole('alert')).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('선택지'), { target: { value: 'Mobile, Desktop, Tablet' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(notify).not.toHaveBeenCalled();
    expect(await countWith(call, 'PC')).toBe(pc);
    expect(rows()[0].textContent).toContain('Mobile, PC, Tablet');
  });
  it('지울 값이 없는 고치기는 확인 없이 저장한다', async () => {
    const { notify } = await renderPage();
    fireEvent.click(screen.getByRole('button', { name: '고치기: Platform' }));
    const dialog = await screen.findByRole('dialog', { name: '필드 고치기: Platform' });
    fireEvent.change(within(dialog).getByLabelText('필드 이름'), { target: { value: 'Device' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('필드를 고쳤습니다: Device', 'success'));
  });
});

/** 요청을 가로채거나 미리 상태를 만든 뒤 그린다. */
async function renderWith(wrap: (call: Call) => Call, before: (call: Call) => Promise<void> = async () => {}) {
  const { call: raw } = setup();
  await before(raw);
  const call = wrap(raw);
  const notify = vi.fn();
  render(
    <I18nProvider>
      <Harness call={call} notify={notify} />
    </I18nProvider>,
  );
  await screen.findByRole('table', { name: '사용자 정의 필드' });
  return { raw, notify };
}
const addField = (call: Call, name: string) => call(`POST ${API}/fields`, { name, type: 'text', options: [], hidden: false });
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};

describe('FieldsPage 지우기 확인·잠금', () => {
  it('지우기 전에 값이 있는 카드 수로 확인받고, 닫으면 지우지 않으며, 지운 뒤 포커스는 필드 추가 버튼', async () => {
    const { raw, notify } = await renderWith((c) => c);
    const had = (await raw<BoardData>(`GET ${API}/board`)).cards.filter((c) => c.custom['fld-001'] !== undefined).length;
    expect(had).toBeGreaterThan(0);
    const delBtn = screen.getByRole('button', { name: '삭제: Platform' });
    act(() => delBtn.focus());
    fireEvent.click(delBtn);
    let dialog = await screen.findByRole('dialog', { name: '필드 지우기: Platform' });
    expect(dialog.textContent).toContain(`값이 있는 카드 ${had}장`);
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(notify).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(1);
    expect(document.activeElement).toBe(delBtn);
    fireEvent.click(delBtn);
    dialog = await screen.findByRole('dialog', { name: '필드 지우기: Platform' });
    fireEvent.click(within(dialog).getByRole('button', { name: '필드와 값 지우기' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(`필드를 지웠습니다: Platform. 값이 있던 카드 ${had}장에서 값도 지웠습니다.`, 'success'));
    await waitFor(() => expect(rows()).toHaveLength(0));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '필드 추가' }));
  });
  it('필드마다 따로 잠근다: A 를 지우는 동안 B 를 지워도 A 가 다시 눌리지 않고 DELETE 는 필드마다 한 번', async () => {
    const holds = new Map<string, ReturnType<typeof deferred>>();
    const deletes: string[] = [];
    await renderWith(
      (call) =>
        (async (spec: string, body?: unknown) => {
          if (spec.startsWith('DELETE')) {
            deletes.push(spec);
            const d = deferred();
            holds.set(spec, d);
            await d.promise;
          }
          return call(spec, body);
        }) as Call,
      async (raw) => {
        await addField(raw, 'Budget');
      },
    );
    const confirmDelete = async (name: string) => {
      fireEvent.click(screen.getByRole('button', { name: `삭제: ${name}` }));
      const dialog = await screen.findByRole('dialog', { name: `필드 지우기: ${name}` });
      fireEvent.click(within(dialog).getByRole('button', { name: '필드와 값 지우기' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };
    await confirmDelete('Platform');
    const platformBtn = screen.getByRole('button', { name: '삭제: Platform' });
    expect(platformBtn.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(platformBtn);
    expect(screen.queryByRole('dialog')).toBeNull();
    await confirmDelete('Budget');
    const budgetId = deletes[1];
    await act(async () => holds.get(deletes[0])!.resolve());
    await waitFor(() => expect(rows()).toHaveLength(1));
    const budgetBtn = screen.getByRole('button', { name: '삭제: Budget' });
    expect(budgetBtn.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(budgetBtn);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(deletes).toHaveLength(2);
    await act(async () => holds.get(budgetId)!.resolve());
    await waitFor(() => expect(rows()).toHaveLength(0));
    expect(deletes).toHaveLength(2);
  });
  it('지우기가 실패하면 토스트로 알리고, 포커스는 그 필드의 삭제 버튼에 남아 다시 누를 수 있다', async () => {
    const { notify } = await renderWith(
      (call) =>
        (async (spec: string, body?: unknown) => {
          if (spec.startsWith('DELETE')) throw new MockApiError('SIMULATED_TIMEOUT', 'lost');
          return call(spec, body);
        }) as Call,
    );
    const delBtn = screen.getByRole('button', { name: '삭제: Platform' });
    act(() => delBtn.focus());
    fireEvent.click(delBtn);
    const dialog = await screen.findByRole('dialog', { name: '필드 지우기: Platform' });
    fireEvent.click(within(dialog).getByRole('button', { name: '필드와 값 지우기' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('요청이 실패했습니다: 시뮬레이션 타임아웃', 'error'));
    expect(rows()).toHaveLength(1);
    expect(document.activeElement).toBe(delBtn);
    expect(delBtn.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(delBtn);
    expect(await screen.findByRole('dialog', { name: '필드 지우기: Platform' })).toBeTruthy();
  });
});

describe('FieldsPage 저장 확인·잠금', () => {
  it('선택형을 숫자형으로 바꾸면 값이 있는 카드 모두로 확인받는다', async () => {
    const { raw } = await renderWith((c) => c);
    const had = (await raw<BoardData>(`GET ${API}/board`)).cards.filter((c) => c.custom['fld-001'] !== undefined).length;
    fireEvent.click(screen.getByRole('button', { name: '고치기: Platform' }));
    const dialog = await screen.findByRole('dialog', { name: '필드 고치기: Platform' });
    fireEvent.change(within(dialog).getByLabelText('형식'), { target: { value: 'number' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain(`카드 ${had}장`);
  });
  it('선택형을 글자형으로 바꾸면 기존 값이 모두 맞아 확인 없이 저장한다', async () => {
    const { notify } = await renderWith((c) => c);
    fireEvent.click(screen.getByRole('button', { name: '고치기: Platform' }));
    const dialog = await screen.findByRole('dialog', { name: '필드 고치기: Platform' });
    fireEvent.change(within(dialog).getByLabelText('형식'), { target: { value: 'text' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('필드를 고쳤습니다: Platform', 'success'));
  });
  it('필드가 상한이면 필드 추가는 잠기고 눌러도 대화상자가 열리지 않는다', async () => {
    await renderWith(
      (c) => c,
      async (raw) => {
        for (let n = 2; n <= MAX_FIELDS; n++) await addField(raw, `Extra ${n}`);
      },
    );
    expect(rows()).toHaveLength(MAX_FIELDS);
    const add = screen.getByRole('button', { name: '필드 추가' });
    expect(add.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(add.getAttribute('aria-describedby') ?? '')?.textContent).toBe(`필드는 최대 ${MAX_FIELDS}개입니다(이 데모에서 정한 값).`);
    fireEvent.click(add);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('확인을 받는 중에 정의를 다시 고치면(지울 값이 여전히 있어도) 확인은 사라진다', async () => {
    await renderWith((c) => c);
    fireEvent.click(screen.getByRole('button', { name: '고치기: Platform' }));
    const dialog = await screen.findByRole('dialog', { name: '필드 고치기: Platform' });
    fireEvent.change(within(dialog).getByLabelText('선택지'), { target: { value: 'Mobile, PC' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('선택지'), { target: { value: 'Mobile' } });
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });
  it('저장이 실패하면 확인 칸을 닫고 포커스를 저장 버튼으로 돌리며, 다시 저장할 수 있다(진행 중 다시 눌러도 한 번)', async () => {
    let patches = 0;
    let hold = deferred();
    await renderWith(
      (call) =>
        (async (spec: string, body?: unknown) => {
          if (spec.startsWith('PATCH')) {
            patches += 1;
            await hold.promise;
            throw new MockApiError('SIMULATED_TIMEOUT', 'lost');
          }
          return call(spec, body);
        }) as Call,
    );
    fireEvent.click(screen.getByRole('button', { name: '고치기: Platform' }));
    const dialog = await screen.findByRole('dialog', { name: '필드 고치기: Platform' });
    fireEvent.change(within(dialog).getByLabelText('선택지'), { target: { value: 'Mobile, PC' } });
    const save = within(dialog).getByRole('button', { name: '저장' });
    fireEvent.click(save);
    const confirm = within(await within(dialog).findByRole('alert')).getByRole('button', { name: '값을 지우고 저장' });
    act(() => confirm.focus());
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    fireEvent.click(save);
    expect(patches).toBe(1);
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    expect(save.getAttribute('aria-disabled')).toBe('true');
    await act(async () => hold.resolve());
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toBe('저장하지 못했습니다: 시뮬레이션 타임아웃'));
    expect(within(dialog).queryByRole('button', { name: '값을 지우고 저장' })).toBeNull();
    expect(document.activeElement).toBe(save);
    expect(save.getAttribute('aria-disabled')).toBeNull();
    hold = deferred();
    fireEvent.click(save);
    const again = within(dialog).getAllByRole('alert').find((a) => a.textContent?.includes('값을 지우고 저장'));
    expect(again).toBeTruthy();
    fireEvent.click(within(again!).getByRole('button', { name: '값을 지우고 저장' }));
    expect(patches).toBe(2);
  });
});
