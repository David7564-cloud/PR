import { useI18n } from '@shared/i18n/I18nProvider';
import { dueItems, type Card } from '../domain';

/** 공개 전 단계인데 14일 안에 공개일이 오거나 이미 지난 카드. today 는 BoardData.today(합성 세계의 오늘). */
export function DueSoon({ cards, today }: { cards: Card[]; today: string }) {
  const { t } = useI18n();
  const items = dueItems(cards, today);
  const when = (days: number) =>
    days < 0 ? t('launchCalendar.due.overdue', { days: -days }) : days === 0 ? t('launchCalendar.due.today') : t('launchCalendar.due.in', { days });
  return (
    <section className="lc-due panel" aria-labelledby="lc-due-h">
      <h3 id="lc-due-h">{t('launchCalendar.due.title')}</h3>
      {items.length === 0 ? (
        <p className="muted">{t('launchCalendar.due.empty')}</p>
      ) : (
        <ul>
          {items.map(({ card, days }) => (
            <li key={card.id} data-testid="lc-due-item">
              <span>
                {card.title} <small className="muted">{t(`launchCalendar.stages.${card.stage}`)}</small>
              </span>
              <span className={days < 0 ? 'lc-overdue' : undefined}>{when(days)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
