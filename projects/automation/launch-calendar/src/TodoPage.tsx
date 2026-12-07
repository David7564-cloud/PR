import { useId } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { Card } from '../domain';
import { LANES, ownerLaneCounts, todoLanes, type Lane } from '../rules';
import { DdayChip } from './Badges';

export interface TodoPageProps {
  cards: readonly Card[];
  today: string;
  onOpen: (card: Card) => void;
}

/** 할 일 레인 7개와 담당자별 건수. 레인 규칙은 rules.ts 의 lanesOf. */
export function TodoPage({ cards, today, onOpen }: TodoPageProps) {
  const { t } = useI18n();
  const id = useId();
  const lanes = todoLanes(cards, today);
  const owners = ownerLaneCounts(cards, today);
  const td = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.todo.${key}`, vars);
  const laneName = (l: Lane) => td(`lanes.${l}`);
  return (
    <section className="lc-todo" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{td('title')}</h2>
      <p className="muted">{td('intro')}</p>
      <div className="lc-lanes">
        {LANES.map((l) => (
          <section key={l} className="lc-lane panel" data-lane={l} aria-labelledby={`${id}-${l}`}>
            <h3 id={`${id}-${l}`}>
              {laneName(l)} <span className="muted">{td('count', { count: lanes[l].length })}</span>
            </h3>
            <p className="muted lc-lane-hint">{td(`hints.${l}`)}</p>
            {lanes[l].length === 0 ? (
              <p className="muted">{td('empty')}</p>
            ) : (
              <ul className="lc-lane-list">
                {lanes[l].map((c) => (
                  <li key={c.id} data-testid="lc-todo-item" data-card-id={c.id}>
                    <button type="button" className="lc-link" onClick={() => onOpen(c)}>
                      {c.title}
                    </button>
                    <DdayChip card={c} today={today} />
                    <span className="muted">{c.owner || td('noOwner')}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      <div className="table-wrap">
        <table className="data-table lc-owner-table">
          <caption>{td('ownerCaption')}</caption>
          <thead>
            <tr>
              <th scope="col">{td('owner')}</th>
              {LANES.map((l) => (
                <th key={l} scope="col">
                  {laneName(l)}
                </th>
              ))}
              <th scope="col">{td('total')}</th>
            </tr>
          </thead>
          <tbody>
            {owners.length === 0 ? (
              <tr>
                <td colSpan={LANES.length + 2}>{td('ownerEmpty')}</td>
              </tr>
            ) : (
              owners.map((r) => (
                <tr key={r.owner || '__none'}>
                  <th scope="row">{r.owner || td('noOwner')}</th>
                  {LANES.map((l) => (
                    <td key={l}>{r.counts[l]}</td>
                  ))}
                  <td>{r.total}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
