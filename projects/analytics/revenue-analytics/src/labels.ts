import { useMemo } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { Catalog, Dimension } from '../domain';
import { OTHER } from '../patterns';

/** 코드(채널·결제수단·국가·장르 id) → 화면 이름. 사전에 없으면 코드를 그대로 보인다. */
export function useLabels() {
  const { t } = useI18n();
  return useMemo(() => {
    const pick = (group: string, id: string) => {
      const key = `revenueAnalytics.${group}.${id}`;
      const v = t(key);
      return v === key ? id : v;
    };
    return {
      channel: (id: string) => pick('channels', id),
      payment: (id: string) => pick('payments', id),
      country: (id: string) => pick('countries', id),
      genre: (id: string) => pick('contentTypes', id),
    };
  }, [t]);
}

/** 차원 값(id) → 화면 이름. 파트너·콘텐츠·담당자는 카탈로그 이름, 나머지는 사전, "그 외" 는 사전. */
export function useDimensionLabel(catalog: Catalog) {
  const { t } = useI18n();
  const labels = useLabels();
  return useMemo(() => {
    const names: Partial<Record<Dimension, Map<string, string>>> = {
      partners: new Map(catalog.partners.map((p) => [p.id, p.name])),
      contents: new Map(catalog.contents.map((c) => [c.id, c.name])),
      managers: new Map(catalog.managers.map((m) => [m.id, m.name])),
    };
    return (dim: Dimension, id: string): string => {
      if (id === OTHER) return t('revenueAnalytics.other');
      if (dim === 'genres') return labels.genre(id);
      if (dim === 'countries') return labels.country(id);
      if (dim === 'channels') return labels.channel(id);
      return names[dim]?.get(id) ?? id;
    };
  }, [catalog, labels, t]);
}
