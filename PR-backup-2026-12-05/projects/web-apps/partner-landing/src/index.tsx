import { toMockApiError } from '@shared/demo-kit/callApi';
import type { DemoApiOptions } from '@shared/demo-kit/DemoProvider';
import { DemoShell } from '@shared/demo-kit/DemoShell';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { KeyValueStore } from '@shared/mock-api/store';
import { PL_ID } from '../domain';
import { registerPartnerLanding } from '../handlers';
import manifest from '../manifest.json';
import { PartnerLandingApp } from './PartnerLandingApp';
import { simulateTraffic } from './Stats';
import './partner-landing.css';

export interface PartnerLandingDemoProps {
  /** 테스트용 주입. 없으면 IndexedDB 네임스페이스 partner-landing. */
  store?: KeyValueStore;
  apiOptions?: DemoApiOptions;
}

/** Partner Landing + Referral QR 데모. 셸의 DemoHost 는 props 없이 렌더한다. */
export default function PartnerLandingDemo({ store, apiOptions }: PartnerLandingDemoProps) {
  const { t } = useI18n();
  return (
    <DemoShell
      demoId={PL_ID}
      store={store}
      apiOptions={apiOptions}
      workflow={manifest.workflow}
      register={(api) => registerPartnerLanding(api)}
      onAdd={async ({ api }) => {
        try {
          const r = await simulateTraffic(api);
          return t('partnerLanding.stats.trafficAdded', { visits: r.visits, applications: r.applications });
        } catch (e) {
          // 담당자가 없으면(전제 조건) 일반 실패 대신 할 일을 알린다(통계 화면 버튼과 같은 문구·정보 알림).
          const ex = toMockApiError(e);
          if (ex.code === 'VALIDATION' && ex.message === 'managers:none') return { message: t('partnerLanding.stats.needManager'), kind: 'info' };
          throw e;
        }
      }}
    >
      <PartnerLandingApp />
    </DemoShell>
  );
}
