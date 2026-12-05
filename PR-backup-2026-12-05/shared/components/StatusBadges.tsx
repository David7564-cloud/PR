import { useI18n } from '@shared/i18n/I18nProvider';
import type { ProjectStatus } from '@shared/registry/schema';

/** 구현 상태·AI 연동·원본 운영 표기. AI 시뮬레이션은 기존 시뮬레이션 배지 색. */
export function StatusBadges({ status }: { status?: ProjectStatus }) {
  const { t } = useI18n();
  if (!status) return null;
  return (
    <div className="badges" data-testid="status-badges">
      <span className="badge">{t(`status.impl.${status.implementationStatus}`)}</span>
      <span className={status.aiIntegrationMode === 'mock-llm' ? 'badge badge-simulated' : 'badge'}>{t(`status.ai.${status.aiIntegrationMode}`)}</span>
      <span className="badge">{t(`status.usage.${status.productionUsageStatus}`)}</span>
    </div>
  );
}
