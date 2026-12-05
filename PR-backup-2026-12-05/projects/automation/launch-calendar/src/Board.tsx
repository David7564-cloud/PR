import { useEffect, useState, type DragEvent } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { STAGES, type Stage } from '@synthetic/world';
import { cardsByStage, type Card } from '../domain';

export interface BoardProps {
  cards: Card[];
  onEdit: (card: Card) => void;
  onDelete: (card: Card) => void;
  onHistory: (card: Card) => void;
  onMove: (card: Card, stage: Stage) => void;
}

const DRAG_TYPE = 'text/plain';

/**
 * 단계 칸반. 단계 변경은 드래그 앤 드롭 또는 카드마다 있는 단계 선택 + "이동"(Enter 또는 버튼).
 * 선택만으로는 옮기지 않는다: 일부 브라우저는 화살표 키에도 change 를 보내 한 칸씩 옮겨지고 포커스를 잃기 때문.
 * 화면에는 id 대신 제목을 보인다. 열 제목은 포커스를 받을 수 있다(삭제 뒤 포커스 복귀 지점).
 */
export function Board({ cards, onEdit, onDelete, onHistory, onMove }: BoardProps) {
  const { t } = useI18n();
  const groups = cardsByStage(cards);
  const [over, setOver] = useState<Stage | null>(null);
  const onDrop = (stage: Stage) => (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setOver(null);
    const card = cards.find((c) => c.id === e.dataTransfer.getData(DRAG_TYPE));
    if (card && card.stage !== stage) onMove(card, stage);
  };
  return (
    <div className="lc-board-wrap" role="region" aria-label={t('launchCalendar.boardLabel')} tabIndex={0}>
      <div className="lc-board">
        {STAGES.map((stage) => (
          <section
            key={stage}
            className={over === stage ? 'lc-col is-over' : 'lc-col'}
            data-stage={stage}
            aria-labelledby={`lc-col-${stage}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(stage);
            }}
            onDragLeave={() => setOver((s) => (s === stage ? null : s))}
            onDrop={onDrop(stage)}
          >
            <h3 id={`lc-col-${stage}`} tabIndex={-1}>
              <span>{t(`launchCalendar.stages.${stage}`)}</span>
              <span className="sr-only"> · </span>
              <span className="muted">{t('launchCalendar.columnCount', { count: groups[stage].length })}</span>
            </h3>
            <ul>
              {groups[stage].map((card) => (
                <li key={card.id}>
                  <article
                    className="lc-card"
                    draggable
                    data-testid="lc-card"
                    data-card-id={card.id}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DRAG_TYPE, card.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                  >
                    <h4>{card.title}</h4>
                    <p className="muted">
                      {card.partner || '—'} · {card.date}
                    </p>
                    <StageMove card={card} onMove={onMove} />
                    <div className="lc-card-actions">
                      <button type="button" className="lc-link" aria-label={t('launchCalendar.editLabel', { title: card.title })} onClick={() => onEdit(card)}>
                        {t('launchCalendar.edit')}
                      </button>
                      <button type="button" className="lc-link" aria-label={t('launchCalendar.historyLabel', { title: card.title })} onClick={() => onHistory(card)}>
                        {t('launchCalendar.history')}
                      </button>
                      <button type="button" className="lc-link" aria-label={t('launchCalendar.deleteLabel', { title: card.title })} onClick={() => onDelete(card)}>
                        {t('launchCalendar.delete')}
                      </button>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** 단계 선택(초안) + 이동. Enter 또는 "이동" 버튼으로만 반영한다. */
function StageMove({ card, onMove }: { card: Card; onMove: (card: Card, stage: Stage) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Stage>(card.stage);
  useEffect(() => setDraft(card.stage), [card.stage]);
  const changed = draft !== card.stage;
  const commit = () => {
    if (changed) onMove(card, draft);
  };
  return (
    <div className="lc-move">
      <select
        aria-label={t('launchCalendar.moveLabel', { title: card.title })}
        value={draft}
        onChange={(e) => setDraft(e.target.value as Stage)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && changed) {
            e.preventDefault();
            commit();
          }
        }}
      >
        {STAGES.map((s) => (
          <option key={s} value={s}>
            {t(`launchCalendar.stages.${s}`)}
          </option>
        ))}
      </select>
      <button type="button" className="lc-link" aria-label={t('launchCalendar.moveButtonLabel', { title: card.title })} aria-disabled={!changed} onClick={commit}>
        {t('launchCalendar.move')}
      </button>
    </div>
  );
}
