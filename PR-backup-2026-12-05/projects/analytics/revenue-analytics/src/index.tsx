import { callApi } from '@shared/demo-kit/callApi';
import type { DemoApiOptions } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { KeyValueStore } from '@shared/mock-api/store';
import { API, RA_ID, type IngestNextResult } from '../domain';
import { registerRevenueAnalytics } from '../handlers';
import manifest from '../manifest.json';
import { RevenueAnalyticsApp } from './RevenueAnalyticsApp';
import './revenue-analytics.css';

export interface RevenueAnalyticsDemoProps {
  /** 테스트용 주입. 없으면 IndexedDB 네임스페이스 revenue-analytics. */
  store?: KeyValueStore;
  apiOptions?: DemoApiOptions;
  /** 적재 이력 시각(테스트 고정용). 없으면 실제 시계. */
  now?: () => Date;
}

/** Revenue Analytics Studio 데모. 셸의 DemoHost 는 props 없이 렌더한다. */
export default function RevenueAnalyticsDemo({ store, apiOptions, now }: RevenueAnalyticsDemoProps) {
  const { t } = useI18n();
  return (
    <DemoShell
      demoId={RA_ID}
      store={store}
      apiOptions={apiOptions}
      workflow={manifest.workflow}
      register={(api) => registerRevenueAnalytics(api, { now })}
      onAdd={async ({ api }) => {
        const r = await callApi<IngestNextResult>(api, `POST ${API}/ingest-next`);
        return r.date ? t('revenueAnalytics.autoIngested', { date: r.date, count: r.added }) : t('revenueAnalytics.nothingToIngest');
      }}
    >
      <RevenueAnalyticsApp />
    </DemoShell>
  );
}
