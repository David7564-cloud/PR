import { callApi } from '@shared/demo-kit/callApi';
import type { DemoApiOptions } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import type { MockLLMOptions } from '@shared/engine/llm';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { KeyValueStore } from '@shared/mock-api/store';
import { API, LC_ID } from '../domain';
import { createLaunchCalendarLLM, registerLaunchCalendar } from '../handlers';
import manifest from '../manifest.json';
import { LaunchCalendarApp } from './LaunchCalendarApp';
import './launch-calendar.css';

export interface LaunchCalendarDemoProps {
  /** 테스트용 주입. 없으면 IndexedDB 네임스페이스 launch-calendar. */
  store?: KeyValueStore;
  apiOptions?: DemoApiOptions;
  llmOptions?: Omit<MockLLMOptions, 'seed'>;
  syncRetryDelayMs?: number;
}

/** Release Schedule Board(콘텐츠 공개 일정 운영 보드) 데모. 셸의 DemoHost 는 props 없이 렌더한다. MockLLM 은 (seed, scenario) 마다 register 안에서 새로 만든다. */
export default function LaunchCalendarDemo({ store, apiOptions, llmOptions, syncRetryDelayMs }: LaunchCalendarDemoProps) {
  const { t } = useI18n();
  return (
    <DemoShell
      demoId={LC_ID}
      store={store}
      apiOptions={apiOptions}
      workflow={manifest.workflow}
      register={(api, { seed }) => registerLaunchCalendar(api, { llm: createLaunchCalendarLLM(seed, llmOptions) })}
      onAdd={async ({ api }) => {
        await callApi(api, `POST ${API}/feed`);
        return t('launchCalendar.feedAdded');
      }}
    >
      <LaunchCalendarApp syncRetryDelayMs={syncRetryDelayMs} />
    </DemoShell>
  );
}
