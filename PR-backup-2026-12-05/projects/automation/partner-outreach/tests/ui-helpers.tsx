import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { callApi } from '@shared/demo-kit/callApi';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore, type KeyValueStore } from '@shared/mock-api/store';
import { API, PO_ID } from '../domain';
import { createOutreachLLM, registerPartnerOutreach } from '../handlers';
import manifest from '../manifest.json';
import { FAST_API, FAST_LLM, NOW } from './helpers';

/** 화면 하나를 데모 틀(배너·툴바·토스트·Mock API) 안에서 렌더한다. 툴바 "데이터 추가"는 가상 소스에 후보 1건. */
export function renderInShell(ui: ReactNode, query = 'seed=42', store: KeyValueStore = createMemoryStore()) {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/partner-outreach?${query}`]}>
        <DemoShell
          demoId={PO_ID}
          store={store}
          apiOptions={FAST_API}
          workflow={manifest.workflow}
          register={(api) => registerPartnerOutreach(api, { llm: createOutreachLLM(42, FAST_LLM), now: () => NOW })}
          onAdd={async ({ api }) => {
            await callApi(api, `POST ${API}/sources/add`);
            return '추가됨';
          }}
        >
          {ui}
        </DemoShell>
      </MemoryRouter>
    </I18nProvider>,
  );
}
