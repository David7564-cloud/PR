import { useState } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { cardsOnDate, monthGrid, shiftMonth, type Card } from '../domain';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/** 공개(예정)일 기준 월 캘린더. today(BoardData.today) 가 속한 달에서 시작하고, 칸의 카드를 누르면 수정 폼을 연다. */
export function MonthCalendar({ cards, today, onOpen }: { cards: Card[]; today: string; onOpen: (card: Card) => void }) {
  const { t, lang } = useI18n();
  const [ym, setYm] = useState(today.slice(0, 7));
  const weeks = monthGrid(ym);
  const byDate = cardsOnDate(cards, ym);
  const [year, month] = ym.split('-').map(Number);
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const total = [...byDate.values()].reduce((n, list) => n + list.length, 0);
  return (
    <section className="lc-calendar" aria-labelledby="lc-cal-h">
      <div className="lc-cal-head">
        <button type="button" className="btn btn-ghost" aria-label={t('launchCalendar.calendar.prev')} onClick={() => setYm((m) => shiftMonth(m, -1))}>
          ‹
        </button>
        <h3 id="lc-cal-h" aria-live="polite">
          {label}
        </h3>
        <button type="button" className="btn btn-ghost" aria-label={t('launchCalendar.calendar.next')} onClick={() => setYm((m) => shiftMonth(m, 1))}>
          ›
        </button>
        <span className="muted">{t('launchCalendar.calendar.count', { count: total })}</span>
      </div>
      <div className="lc-cal-wrap">
        <table className="lc-cal">
          <caption className="sr-only">{t('launchCalendar.calendar.caption', { month: label })}</caption>
          <thead>
            <tr>
              {WEEKDAYS.map((d) => (
                <th key={d} scope="col">
                  {t(`launchCalendar.calendar.weekdays.${d}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, i) => (
              <tr key={i}>
                {week.map((date, j) => (
                  <td key={date ?? `blank-${i}-${j}`} aria-current={date === today ? 'date' : undefined} className={date === today ? 'lc-today' : undefined}>
                    {date && (
                      <>
                        <span className="lc-day">{Number(date.slice(8))}</span>
                        {(byDate.get(date) ?? []).map((c) => (
                          <button key={c.id} type="button" className="lc-cal-item" title={c.title} data-testid="lc-cal-item" onClick={() => onOpen(c)}>
                            {c.title}
                          </button>
                        ))}
                      </>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
