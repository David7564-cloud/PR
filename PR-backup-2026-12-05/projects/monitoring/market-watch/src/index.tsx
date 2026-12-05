import { callApi } from '@shared/demo-kit/callApi';
import type { DemoApiOptions } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { KeyValueStore } from '@shared/mock-api/store';
import { API, MW_ID, type WatchItem } from '../domain';
import { registerMarketWatch } from '../handlers';
import manifest from '../manifest.json';
import { MarketWatchApp } from './MarketWatchApp';
import './market-watch.css';

export interface MarketWatchDemoProps {
  /** 테스트용 주입. 없으면 IndexedDB 네임스페이스 market-watch. */
  store?: KeyValueStore;
  apiOptions?: DemoApiOptions;
}

/** 외부 채널 랭킹 모니터링 데모. 셸의 DemoHost 는 props 없이 렌더한다. */
export default function MarketWatchDemo({ store, apiOptions }: MarketWatchDemoProps) {
  const { t } = useI18n();
  return (
    <DemoShell
      demoId={MW_ID}
      store={store}
      apiOptions={apiOptions}
      workflow={manifest.workflow}
      register={(api) => registerMarketWatch(api)}
      onAdd={async ({ api }) => {
        const item = await callApi<WatchItem>(api, `POST ${API}/watchlist/suggest`);
        return t('marketWatch.watch.added', { name: item.name });
      }}
    >
      <MarketWatchApp />
    </DemoShell>
  );
}
