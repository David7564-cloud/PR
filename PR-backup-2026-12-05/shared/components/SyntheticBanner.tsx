import { useI18n } from '@shared/i18n/I18nProvider';

export function SyntheticBanner({ seed }: { seed: number }) {
  const { t } = useI18n();
  return (
    <div className="banner-synthetic" role="note">
      <span aria-hidden="true">●</span>
      {t('banner.synthetic', { seed })}
    </div>
  );
}
