import { useI18n } from '@shared/i18n/I18nProvider';
import type { Category } from '@shared/registry/schema';

export function KindBadge({ kind }: { kind: 'live' | 'simulated' }) {
  const { t } = useI18n();
  return <span className={`badge badge-${kind}`}>{t(kind === 'live' ? 'common.live' : 'common.simulated')}</span>;
}

export function WipBadge() {
  const { t } = useI18n();
  return <span className="badge badge-wip">{t('common.comingSoon')}</span>;
}

export function CategoryTag({ category }: { category: Category }) {
  const { t } = useI18n();
  return <span className="tag">{t(`categories.${category}`)}</span>;
}

/** 규칙 기반 MockLLM 결과에 붙이는 배지. */
export function AiSimBadge() {
  const { t } = useI18n();
  return (
    <span className="badge badge-simulated" data-testid="ai-sim-badge">
      {t('common.aiSimulated')}
    </span>
  );
}
