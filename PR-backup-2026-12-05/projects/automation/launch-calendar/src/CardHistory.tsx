import { Dialog } from '@shared/components/Dialog';
import { ErrorState, LoadingState } from '@shared/components/StatusViews';
import { callApi } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, type Card, type HistoryEntry } from '../domain';
import { useLabels } from './labels';

/** 카드별 변경 이력(최신 먼저). 시각만 실제 시계 기준이다. */
export function CardHistory({ card, onClose }: { card: Card; onClose: () => void }) {
  const { t, lang } = useI18n();
  const labels = useLabels();
  const { api, version } = useDemoWorld();
  const list = useApi(() => callApi<HistoryEntry[]>(api, `GET ${API}/cards/${card.id}/history`), [api, version, card.id]);
  const locale = lang === 'ko' ? 'ko-KR' : 'en-US';

  let body;
  if (list.status === 'error') body = <ErrorState onRetry={list.retry} />;
  else if (list.data === undefined) body = <LoadingState />;
  else if (list.data.length === 0) body = <p className="muted">{t('launchCalendar.historyDialog.empty')}</p>;
  else
    body = (
      <ol className="lc-history">
        {list.data.map((h) => (
          <li key={h.id} data-testid="lc-history-entry">
            <b>{t(`launchCalendar.historyDialog.actions.${h.action}`)}</b> · {new Date(h.at).toLocaleString(locale)} ·{' '}
            {t(`launchCalendar.historyDialog.via.${h.via}`)}
            {h.changes.length > 0 && (
              <ul>
                {h.changes.map((c) => (
                  <li key={c.field}>
                    {t(`launchCalendar.fields.${c.field}`)}: {labels.fieldValue(c.field, c.from)} → {labels.fieldValue(c.field, c.to)}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    );

  return (
    <Dialog title={t('launchCalendar.historyDialog.title', { title: card.title })} onClose={onClose} testId="lc-history">
      <button type="button" className="btn btn-ghost" onClick={onClose}>
        {t('launchCalendar.historyDialog.close')}
      </button>
      {body}
    </Dialog>
  );
}
