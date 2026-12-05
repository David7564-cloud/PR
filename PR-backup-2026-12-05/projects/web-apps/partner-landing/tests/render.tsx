import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import { registerPartnerLanding } from '../handlers';
import manifest from '../manifest.json';
import { FAST_API, NOW } from './helpers';

/**
 * 테스트용 저장소: `fail = true` 면 키트 메타 밖의 읽기가 실패하고(첫 조회 실패·다시 읽기 실패),
 * `hold()` 중에는 읽기가 멈춘다(처리 중 상태 확인). hold 가 돌려준 함수를 부르면 풀린다.
 */
export interface TestStore extends KeyValueStore {
  fail: boolean;
  hold: () => () => void;
  /** 다음 쓰기가 끝나면 fail 을 켠다(변경 요청은 성공하고 뒤따르는 다시 읽기가 실패). */
  failAfterNextWrite: () => void;
}
export function createTestStore(): TestStore {
  const inner = createMemoryStore();
  let gate: Promise<void> | null = null;
  let armed = false;
  const store: TestStore = {
    fail: false,
    failAfterNextWrite() {
      armed = true;
    },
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
      if (key !== DEMO_META_KEY) {
        if (gate) await gate;
        if (store.fail) throw new Error('store down');
      }
      return inner.get<T>(key);
    },
    async set(key, value) {
      await inner.set(key, value);
      if (armed && key !== DEMO_META_KEY) {
        armed = false;
        store.fail = true;
      }
    },
    delete: (key) => inner.delete(key),
    keys: () => inner.keys(),
    clear: () => inner.clear(),
  };
  return store;
}

/** 데모 키트(DemoShell) 안에서 화면 하나를 렌더한다. 지연 0·무작위 오류 0. */
export function renderInDemo(ui: ReactNode, query = 'seed=42', store: KeyValueStore = createMemoryStore()) {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/partner-landing?${query}`]}>
        <DemoShell
          demoId="partner-landing"
          store={store}
          apiOptions={FAST_API}
          workflow={manifest.workflow}
          register={(api) => registerPartnerLanding(api, { now: () => NOW })}
        >
          {ui}
        </DemoShell>
      </MemoryRouter>
    </I18nProvider>,
  );
}

/** blob URL 다운로드를 가로채 Blob 을 모은다. */
export function captureDownloads(spyClick: () => void): Blob[] {
  const blobs: Blob[] = [];
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: (b: Blob) => {
      blobs.push(b);
      return 'blob:test';
    },
  });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => {} });
  spyClick();
  return blobs;
}
