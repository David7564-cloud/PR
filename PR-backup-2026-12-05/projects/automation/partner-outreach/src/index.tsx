import { callApi } from '@shared/demo-kit/callApi';
import type { DemoApiOptions } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import type { MockLLMOptions } from '@shared/engine/llm';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { KeyValueStore } from '@shared/mock-api/store';
import { API, PO_ID } from '../domain';
import { createOutreachLLM, registerPartnerOutreach } from '../handlers';
import manifest from '../manifest.json';
import { OutreachApp } from './OutreachApp';
import './partner-outreach.css';

export interface PartnerOutreachDemoProps {
  /** 테스트용 주입. 없으면 IndexedDB 네임스페이스 partner-outreach. */
  store?: KeyValueStore;
  apiOptions?: DemoApiOptions;
  llmOptions?: Omit<MockLLMOptions, 'seed'>;
  runRetryDelayMs?: number;
}

/** 파트너 발굴·연락 파이프라인 데모. 셸의 DemoHost 는 props 없이 렌더한다. 메일은 보내지 않는다(발송은 시뮬레이션). */
export default function PartnerOutreachDemo({ store, apiOptions, llmOptions, runRetryDelayMs }: PartnerOutreachDemoProps) {
  const { t } = useI18n();
  return (
    <DemoShell
      demoId={PO_ID}
      store={store}
      apiOptions={apiOptions}
      workflow={manifest.workflow}
      register={(api, { seed }) => registerPartnerOutreach(api, { llm: createOutreachLLM(seed, llmOptions) })}
      onAdd={async ({ api }) => {
        await callApi(api, `POST ${API}/sources/add`);
        return t('partnerOutreach.toast.sourceAdded');
      }}
    >
      <OutreachApp runRetryDelayMs={runRetryDelayMs} />
    </DemoShell>
  );
}
