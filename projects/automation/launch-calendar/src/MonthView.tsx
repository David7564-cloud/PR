import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { monthGrid, shiftMonth, type Card } from '../domain';
import { cardsByDay, dday } from '../rules';
import { ddayText, useLabels } from './labels';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export interface MonthViewProps {
  cards: readonly Card[];
  today: string;
  /** 데모 세계(API 인스턴스)가 바뀌면 달라지는 값. 바뀌면(또는 today 가 바뀌면) 오늘이 속한 달로 돌아간다. */
  worldKey?: unknown;
  onOpen: (card: Card) => void;
}

/**
 * 공개 예정일 기준 월 보기. 오늘이 속한 달에서 시작한다. 날짜 칸 안의 칩은 내부 등급 순이고,
 * 칩에 포커스하거나 마우스를 올리면 미리보기를 띄운다(열려 있는 동안 문서 어디서든 Escape 로 닫는다). 칩을 누르면 카드 상세를 연다.
 */
export function MonthView({ cards, today, worldKey, onOpen }: MonthViewProps) {
  const { t, lang } = useI18n();
  const labels = useLabels();
  const tipId = useId();
  const [ym, setYm] = useState(today.slice(0, 7));
  const [preview, setPreview] = useState<string | null>(null);
  const first = useRef(true);

  // 세계나 오늘이 바뀌면 오늘의 달로 돌아가고 미리보기를 닫는다(처음 그릴 때는 이미 그 달이다).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setYm(today.slice(0, 7));
    setPreview(null);
  }, [worldKey, today]);

  // 마우스로 연 미리보기는 칩에 포커스가 없으므로 문서에서 Escape 를 받는다.
  useEffect(() => {
    if (preview === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreview(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [preview]);
  const weeks = monthGrid(ym);
  const byDate = cardsByDay(cards, ym);
  const [year, month] = ym.split('-').map(Number);
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const total = [...byDate.values()].reduce((n, list) => n + list.length, 0);
  const hide = (cardId: string) => setPreview((p) => (p === cardId ? null : p));
  const line = (field: string, value: string) => `${t(`launchCalendar.fields.${field}`)}: ${value}`;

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
                          <div key={c.id} className="lc-cal-chip" onMouseEnter={() => setPreview(c.id)} onMouseLeave={() => hide(c.id)}>
                            <button
                              type="button"
                              className={`lc-cal-item lc-grade-${c.grade || 'none'}`}
                              data-testid="lc-cal-item"
                              data-card-id={c.id}
                              aria-describedby={preview === c.id ? tipId : undefined}
                              onClick={() => onOpen(c)}
                              onFocus={() => setPreview(c.id)}
                              onBlur={() => hide(c.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape' && preview === c.id) {
                                  e.stopPropagation();
                                  setPreview(null);
                                }
                              }}
                            >
                              <span className="lc-cal-grade" aria-hidden="true">
                                {c.grade ? labels.grade(c.grade) : '-'}
                              </span>
                              {c.title}
                            </button>
                            {preview === c.id && (
                              <div role="tooltip" id={tipId} className="lc-cal-tip panel">
                                <strong>{c.title}</strong>
                                <span>{line('partner', c.partner || t('launchCalendar.none'))}</span>
                                <span>{line('grade', labels.grade(c.grade))}</span>
                                <span>{line('collab', labels.collab(c.collab))}</span>
                                <span>{line('dday', ddayText(dday(c, today)))}</span>
                              </div>
                            )}
                          </div>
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
