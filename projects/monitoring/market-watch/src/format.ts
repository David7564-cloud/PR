import type { DiffEntry } from '../domain';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** ISO 시각 → `YYYY-MM-DD HH:mm` (가상 시각, UTC 그대로). 브라우저 시간대에 따라 바뀌지 않게 문자열로 자른다. */
export const fmtTime = (iso: string): string => iso.slice(0, 16).replace('T', ' ');
/** ISO 시각 → `HH:mm:ss` */
export const fmtClock = (iso: string): string => iso.slice(11, 19);

/** 순위 변동(양수 = 상승). 없거나 0 이면 "-". */
export function deltaText(t: Translate, delta: number | null): string {
  if (delta === null || delta === 0) return '-';
  return delta > 0 ? t('marketWatch.diff.up', { n: delta }) : t('marketWatch.diff.down', { n: -delta });
}

export function entryText(t: Translate, kind: 'new' | 'riser' | 'dropout', e: DiffEntry): string {
  if (kind === 'dropout') return `${e.name} ${t('marketWatch.diff.prevRank', { rank: e.prevRank ?? 0 })}`;
  if (kind === 'riser') return `#${e.rank ?? 0} ${e.name} ${deltaText(t, e.delta)}`;
  return `#${e.rank ?? 0} ${e.name}`;
}
