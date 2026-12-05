import { Link } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';

export interface Crumb { label: string; to?: string }

/** 상위 메뉴 › 현재 페이지. 마지막 항목은 링크 없이 aria-current="page". */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t('common.breadcrumb')} className="breadcrumbs">
      <ol>
        {items.map((c, i) => (
          <li key={`${i}-${c.label}`}>
            {c.to && i < items.length - 1 ? <Link to={c.to}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
