import { useI18n } from '@shared/i18n/I18nProvider';
import { LIST_LIMIT, RISER_MIN, type DiffEntry, type SnapshotDiff } from '../domain';
import { entryText } from './format';

/** 신규 진입·급상승·이탈 세 목록(각 최대 LIST_LIMIT). 비교할 이전 수집이 없으면 그리지 않는다. */
export function DiffPanel({ diff }: { diff: SnapshotDiff }) {
  const { t } = useI18n();
  if (!diff.hasPrev) return null;
  const list = (kind: 'new' | 'riser' | 'dropout', items: DiffEntry[]) =>
    items.length === 0 ? (
      <p className="muted">{t('marketWatch.diff.none')}</p>
    ) : (
      <ol>
        {items.slice(0, LIST_LIMIT).map((e) => (
          <li key={e.itemId}>{entryText(t, kind, e)}</li>
        ))}
      </ol>
    );
  return (
    <section className="mw-diff panel" aria-labelledby="mw-diff-h">
      <h3 id="mw-diff-h">{t('marketWatch.diff.title')}</h3>
      <div className="mw-diff-grid">
        <div>
          <h4>{t('marketWatch.diff.newEntries', { count: diff.newEntries.length })}</h4>
          {list('new', diff.newEntries)}
        </div>
        <div>
          <h4>{t('marketWatch.diff.risers', { min: RISER_MIN, count: diff.risers.length })}</h4>
          {list('riser', diff.risers)}
        </div>
        <div>
          <h4>{t('marketWatch.diff.dropouts', { count: diff.dropouts.length })}</h4>
          {list('dropout', diff.dropouts)}
        </div>
      </div>
    </section>
  );
}
