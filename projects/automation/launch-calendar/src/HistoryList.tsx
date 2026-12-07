import { useI18n } from '@shared/i18n/I18nProvider';
import type { FieldDef, HistoryEntry } from '../domain';
import { timeText, useLabels } from './labels';

export interface HistoryListProps {
  /** 최신이 위. 정렬은 API(`GET /history`)가 한다. */
  entries: readonly HistoryEntry[];
  fields: readonly FieldDef[];
  caption: string;
  /** 여러 카드의 이력을 섞어 보일 때 카드 열을 보인다. */
  showCard?: boolean;
}

/** 변경 이력 표. 필드 이름과 값은 화면 이름으로 바꾸고, 바꾼 사람이 빈 값이면 자동수집이다. */
export function HistoryList({ entries, fields, caption, showCard = false }: HistoryListProps) {
  const { t } = useI18n();
  const labels = useLabels();
  if (entries.length === 0) return <p className="muted lc-history-empty">{t('launchCalendar.history.empty')}</p>;
  return (
    <div className="table-wrap">
      <table className="data-table lc-history">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t('launchCalendar.history.at')}</th>
            {showCard && <th scope="col">{t('launchCalendar.history.card')}</th>}
            <th scope="col">{t('launchCalendar.history.action')}</th>
            <th scope="col">{t('launchCalendar.history.changes')}</th>
            <th scope="col">{t('launchCalendar.history.by')}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((h) => (
            <tr key={h.id} data-testid="lc-history-entry" data-action={h.action}>
              <td className="lc-nowrap">{timeText(h.at)}</td>
              {showCard && <td>{h.cardTitle}</td>}
              <td>{t(`launchCalendar.history.actions.${h.action}`)}</td>
              <td>
                <ul className="lc-changes">
                  {h.changes.map((c) => (
                    <li key={c.field}>
                      {t('launchCalendar.history.change', {
                        field: labels.field(c.field, fields),
                        from: labels.fieldValue(c.field, c.from),
                        to: labels.fieldValue(c.field, c.to),
                      })}
                    </li>
                  ))}
                </ul>
              </td>
              <td>{h.by || t('launchCalendar.history.auto')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
