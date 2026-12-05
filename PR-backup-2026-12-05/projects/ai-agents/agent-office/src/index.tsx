import { useMemo } from 'react';
import { registry } from '@app/registry';
import { callApi } from '@shared/demo-kit/callApi';
import type { DemoApiOptions } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import type { MockLLMOptions } from '@shared/engine/llm';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { KeyValueStore } from '@shared/mock-api/store';
import { AO_ID, API, type OfficeData, type ProjectCandidate, type Session } from '../domain';
import { createAgentOfficeLLM, registerAgentOffice } from '../handlers';
import manifest from '../manifest.json';
import { toCandidate } from '../router';
import { AgentOfficeApp } from './AgentOfficeApp';
import './agent-office.css';

export interface AgentOfficeDemoProps {
  /** 테스트용 주입. 없으면 IndexedDB 네임스페이스 agent-office. */
  store?: KeyValueStore;
  apiOptions?: DemoApiOptions;
  llmOptions?: Omit<MockLLMOptions, 'seed'>;
  /** 테스트용 라우팅 후보. 없으면 이 포트폴리오의 레지스트리(결정 A1). */
  candidates?: ProjectCandidate[];
  stepDelayMs?: number;
  retryDelayMs?: number;
}

/** Agent Office 데모. 셸의 DemoHost 는 props 없이 렌더한다. MockLLM 은 (seed, scenario) 마다 register 안에서 새로 만든다. */
export default function AgentOfficeDemo({ store, apiOptions, llmOptions, candidates, stepDelayMs, retryDelayMs }: AgentOfficeDemoProps) {
  const { t } = useI18n();
  const list = useMemo(() => candidates ?? registry.entries.map(toCandidate), [candidates]);
  return (
    <DemoShell
      demoId={AO_ID}
      store={store}
      apiOptions={apiOptions}
      workflow={manifest.workflow}
      register={(api, { seed }) => registerAgentOffice(api, { llm: createAgentOfficeLLM(seed, llmOptions), candidates: list })}
      onAdd={async ({ api }) => {
        // 데이터 추가 = 현재 언어의 예시 지시 하나로 새 세션(결정 A11). 세션 수에 따라 예시를 돌아가며 쓴다.
        const office = await callApi<OfficeData>(api, `GET ${API}/office`);
        const sample = office.samples[office.sessions.length % office.samples.length];
        const s = await callApi<Session>(api, `POST ${API}/sessions`, { instruction: t(`agentOffice.samples.${sample.key}`, sample.vars) });
        return t('agentOffice.sampleAdded', { title: s.title });
      }}
    >
      <AgentOfficeApp stepDelayMs={stepDelayMs} retryDelayMs={retryDelayMs} />
    </DemoShell>
  );
}
