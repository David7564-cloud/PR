// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import type { PoState } from '../domain';
import { STATE_KEY } from '../handlers';
import PartnerOutreachDemo from '../src';
import { FAST_API, FAST_LLM } from './helpers';

/** 상태 키 읽기 수를 세고, hold() 중에는 상태 읽기를 멈추는 테스트 저장소. */
function countingStore() {
  const inner = createMemoryStore();
  let gate: Promise<void> | null = null;
  const counter = { stateReads: 0 };
  const store: KeyValueStore & { hold: () => () => void } = {
    hold() {
      let release = () => {};
      gate = new Promise<void>((r) => {
        release = () => {
          gate = null;
          r();
        };
      });
      return () => release();
    },
    async get<T>(key: string) {
      if (key === STATE_KEY) {
        counter.stateReads += 1;
        if (gate) await gate;
      }
      return inner.get<T>(key);
    },
    set: (k, v) => inner.set(k, v),
    delete: (k) => inner.delete(k),
    keys: () => inner.keys(),
    clear: () => inner.clear(),
  };
  return { store, counter, inner };
}

function renderDemo(store: KeyValueStore, query = 'seed=42') {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/partner-outreach?${query}`]}>
        <PartnerOutreachDemo store={store} apiOptions={FAST_API} llmOptions={FAST_LLM} runRetryDelayMs={0} />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const idle = (name: string) => waitFor(() => expect(screen.getByRole('button', { name }).getAttribute('aria-disabled')).toBeNull());

describe('Partner Outreach 앱: 다시 읽기·대화상자', () => {
  it('작업 실행 한 번은 목록을 한 번만 다시 읽는다(실행 요청 1 + 다시 읽기 1)', async () => {
    const { store, counter } = countingStore();
    renderDemo(store);
    await screen.findByText('아직 수집한 후보가 없습니다');
    await new Promise((r) => setTimeout(r, 50));
    const before = counter.stateReads;
    fireEvent.click(screen.getByRole('button', { name: '후보 수집 실행' }));
    await screen.findByRole('table', { name: '후보 목록' });
    await idle('제외 매칭 실행');
    await new Promise((r) => setTimeout(r, 100));
    expect(counter.stateReads - before).toBe(2);
  });

  it('후보 A 의 요청이 NOT_FOUND 로 끝날 때 다른 후보 B 의 대화상자가 열려 있으면 닫지 않는다', async () => {
    const { store, inner } = countingStore();
    renderDemo(store, 'seed=42&scenario=empty');
    await screen.findByText('가상 소스에 후보가 없습니다');
    for (let i = 0; i < 2; i++) {
      fireEvent.click(screen.getByText('데이터 추가'));
      await screen.findByText(`가상 소스 ${i + 1}건 대기`);
    }
    await idle('후보 수집 실행');
    fireEvent.click(screen.getByRole('button', { name: '후보 수집 실행' }));
    await waitFor(() => expect(document.querySelectorAll('[data-lead-id]')).toHaveLength(2));
    await idle('제외 매칭 실행');
    fireEvent.click(screen.getByRole('button', { name: '제외 매칭 실행' }));
    await waitFor(() => expect(document.querySelector('[data-lead-id="extra-001"]')?.getAttribute('data-status')).toBe('ready'));
    const names = [...document.querySelectorAll('[data-lead-id]')].map((e) => e.closest('tr')!.querySelector('td')!.textContent!);

    // 후보 A 의 대화상자에서 "제외(보류)" 를 누르기 직전에 A 를 저장소에서 지운다 → 요청은 NOT_FOUND.
    fireEvent.click(screen.getByRole('button', { name: `열기: ${names[0]}` }));
    const s = (await inner.get<PoState>(STATE_KEY))!;
    expect(await inner.get(DEMO_META_KEY)).toBeTruthy();
    await inner.set(STATE_KEY, { ...s, leads: s.leads.filter((l) => l.id !== 'extra-001') });
    const release = store.hold();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '제외(보류)' }));
    // 응답 전에 A 를 닫고 B 를 연다.
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: `열기: ${names[1]}` }));
    expect(screen.getByRole('dialog', { name: `후보 상세 · ${names[1]}` })).toBeTruthy();
    release();
    expect(await screen.findByText(/요청이 실패했습니다: 대상을 찾을 수 없음/)).toBeTruthy();
    expect(screen.getByRole('dialog', { name: `후보 상세 · ${names[1]}` })).toBeTruthy();
  });
});
