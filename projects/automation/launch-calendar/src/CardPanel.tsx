import { Fragment, useCallback, useId, useMemo, useState, type Ref } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { Card, CardPatch, FieldDef } from '../domain';
import { LATE_STEPS, panelSections } from '../rules';
import { CardTile, sanitizeTile, tileKeys } from './CardTile';
import { useLabels } from './labels';
import { usePref } from './prefs';
import { TileSettings } from './TileSettings';

export interface CardPanelProps {
  cards: readonly Card[];
  today: string;
  fields: readonly FieldDef[];
  onOpen: (card: Card) => void;
  onPatch: (card: Card, patch: CardPatch) => unknown;
  /** 패널 제목(h2). 앱의 '카드 패널로 건너뛰기' 가 포커스를 옮기는 곳. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** 왼쪽 띠 단계별 지난 일수 범위(rules 의 LATE_STEPS 와 같은 경계). */
const BANDS = [
  { level: 1, vars: { from: 1, to: LATE_STEPS[0] } },
  { level: 2, vars: { from: LATE_STEPS[0] + 1, to: LATE_STEPS[1] } },
  { level: 3, vars: { from: LATE_STEPS[1] } },
] as const;

/** 오른쪽 카드 패널: 구간 3개 × 접는 묶음 4개. 왼쪽 본문과 따로 스크롤한다(CSS). */
export function CardPanel({ cards, today, fields, onOpen, onPatch, headingRef }: CardPanelProps) {
  const { t } = useI18n();
  const labels = useLabels();
  const id = useId();
  const sanitize = useCallback((raw: unknown) => sanitizeTile(raw, fields), [fields]);
  const [tileFields, setTileFields] = usePref('tile-fields', sanitize);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [settings, setSettings] = useState(false);
  const sections = useMemo(() => panelSections(cards), [cards]);
  const toggle = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <section className="lc-panel" aria-label={t('launchCalendar.panel.region')}>
      <div className="lc-panel-head">
        <h2 ref={headingRef} tabIndex={-1}>
          {t('launchCalendar.panel.region')}
        </h2>
        <button type="button" className="btn btn-ghost" onClick={() => setSettings(true)}>
          {t('launchCalendar.tile.settings')}
        </button>
      </div>
      {/* 구간 요약: 패널 위쪽만 보여도 세 구간의 장수가 보이고, 누르면 그 구간 제목으로 옮긴다. */}
      <div className="lc-seg-jump" role="group" aria-label={t('launchCalendar.panel.jumpLabel')}>
        {sections.map((sec, i) => (
          <Fragment key={sec.segment}>
            {i > 0 && <span aria-hidden="true"> · </span>}
            <button
              type="button"
              className="lc-link"
              onClick={() => {
                const h = document.getElementById(`${id}-seg-${sec.segment}`);
                h?.focus();
                h?.scrollIntoView?.({ block: 'start' });
              }}
            >
              {t(`launchCalendar.panel.segments.${sec.segment}`)} {sec.total}
            </button>
          </Fragment>
        ))}
      </div>
      <div className="lc-band-legend" data-testid="lc-band-legend">
        <p className="muted">{t('launchCalendar.panel.bandLegend')}</p>
        <ul>
          {BANDS.map((b) => (
            <li key={b.level}>
              <span aria-hidden="true" className={`lc-band-swatch lc-band-${b.level}`} />
              {t(`launchCalendar.panel.bands.${b.level}`, b.vars)}
            </li>
          ))}
        </ul>
      </div>
      {sections.map((sec) => (
        // 이름 있는 영역은 패널 하나만 둔다. 구간은 제목(h3)으로 나눈다.
        <div key={sec.segment} className="lc-seg" data-segment={sec.segment}>
          <h3 id={`${id}-seg-${sec.segment}`} tabIndex={-1}>
            {t(`launchCalendar.panel.segments.${sec.segment}`)} <span className="muted">{t('launchCalendar.panel.count', { count: sec.total })}</span>
          </h3>
          {sec.groups.map((g) => {
            const key = `${sec.segment}-${g.group}`;
            const open = !collapsed.has(key);
            const bodyId = `${id}-${key}`;
            return (
              <div key={g.group} className="lc-group" data-group={g.group}>
                <button type="button" className="lc-group-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => toggle(key)}>
                  {t(`launchCalendar.panel.groups.${g.group}`)} <span className="muted">({g.cards.length})</span>
                </button>
                <div id={bodyId} className="lc-group-body" hidden={!open}>
                  {g.cards.length === 0 ? (
                    <p className="muted lc-group-empty">{t('launchCalendar.panel.emptyGroup')}</p>
                  ) : (
                    g.cards.map((c) => <CardTile key={c.id} card={c} today={today} fields={fields} tileFields={tileFields} onOpen={onOpen} onPatch={onPatch} />)
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
      {settings && (
        <TileSettings
          value={tileFields}
          keys={tileKeys(fields)}
          label={(k) => labels.field(k, fields)}
          onChange={setTileFields}
          onReset={() => setTileFields(sanitizeTile(null, fields))}
          onClose={() => setSettings(false)}
        />
      )}
    </section>
  );
}
