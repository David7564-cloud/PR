import { Fragment } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { valueText, type Card, type CardPatch, type FieldDef } from '../domain';
import { lateLevel } from '../rules';
import { DdayChip, FieldBadge, isBadgeField, NewBadge, SourceBadge } from './Badges';
import { useLabels } from './labels';

/** 카드에 보일 수 있는 칸(제목·D-day 는 늘 보인다). 사용자 정의 필드는 `custom:<id>`. */
export const TILE_FIELDS = ['kind', 'partner', 'owner', 'country', 'genre', 'grade', 'ageRating', 'date', 'earlyDate', 'source', 'collab', 'supports', 'productId'] as const;
export const DEFAULT_TILE: readonly string[] = ['grade', 'collab', 'supports', 'source', 'owner', 'date'];

export function tileKeys(fields: readonly FieldDef[]): string[] {
  return [...TILE_FIELDS, ...fields.filter((f) => !f.hidden).map((f) => `custom:${f.id}`)];
}

/** 저장된 카드 표시 맞춤을 지금 필드에 맞춘다. 배열이 아니면 기본값, 모르는 칸·중복은 뺀다. */
export function sanitizeTile(raw: unknown, fields: readonly FieldDef[]): string[] {
  const keys = tileKeys(fields);
  if (!Array.isArray(raw)) return DEFAULT_TILE.filter((k) => keys.includes(k));
  return [...new Set(raw.filter((k): k is string => typeof k === 'string' && keys.includes(k)))];
}

export interface CardTileProps {
  card: Card;
  today: string;
  fields: readonly FieldDef[];
  tileFields: readonly string[];
  onOpen: (card: Card) => void;
  onPatch: (card: Card, patch: CardPatch) => unknown;
}

export function CardTile({ card, today, fields, tileFields, onOpen, onPatch }: CardTileProps) {
  const { t } = useI18n();
  const labels = useLabels();
  // 칸·배지 사이에 띄어쓰기를 둔다. flex 안의 공백 글자는 화면 배치에 영향이 없고, 복사·읽기 프로그램에서는 낱말이 붙지 않는다.
  return (
    <article className={`lc-tile lc-band-${lateLevel(card, today)}`} data-testid="lc-tile" data-card-id={card.id} data-collab={card.collab}>
      <div className="lc-tile-head">
        {card.collab === 'undecided' && (
          <>
            <NewBadge />{' '}
          </>
        )}
        <button type="button" className="lc-link lc-tile-title" onClick={() => onOpen(card)}>
          {card.title}
        </button>{' '}
        <DdayChip card={card} today={today} />
      </div>{' '}
      <div className="lc-tile-body">
        {tileFields.map((key, i) => (
          <Fragment key={key}>
            {i > 0 && ' '}
            <span className="lc-tile-field" data-field={key}>
              {key === 'source' ? (
                <SourceBadge source={card.source} />
              ) : isBadgeField(key) ? (
                <FieldBadge card={card} field={key} onPatch={onPatch} emptyText={key === 'supports' ? t('launchCalendar.tile.noSupport') : undefined} />
              ) : (
                <>
                  <span className="lc-tile-key">{labels.field(key, fields)}</span>{' '}
                  <span className="lc-tile-value">{labels.fieldValue(key, valueText(card, key))}</span>
                </>
              )}
            </span>
          </Fragment>
        ))}
      </div>
    </article>
  );
}
