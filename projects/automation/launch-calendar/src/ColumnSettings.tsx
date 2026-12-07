import { useEffect, useRef, useState } from 'react';
import { Dialog } from '@shared/components/Dialog';
import { useI18n } from '@shared/i18n/I18nProvider';
import { MAX_WIDTH, MIN_WIDTH, moveColumn, resizeColumn, toggleColumn, WIDTH_STEP, type ColumnPref } from './listModel';

export interface ColumnSettingsProps {
  columns: readonly ColumnPref[];
  label: (key: string) => string;
  onChange: (next: ColumnPref[]) => void;
  onReset: () => void;
  onClose: () => void;
}

type Dir = 'up' | 'down';

/**
 * 열 표시·순서·폭. 바꾸면 바로 적용된다. 순서는 위로·아래로 버튼으로 바꾼다(키보드로도 가능).
 * 옮긴 뒤 포커스는 그 열의 같은 버튼에 남고, 그 버튼이 잠기면 반대 방향 버튼으로 간다.
 * 폭 칸은 글자 초안을 두어 치는 도중의 빈 칸·범위 밖 값을 허용한다. 범위 안 값은 바로 적용하고, 포커스 이탈·Enter 때 잘라서 적용한다.
 */
export function ColumnSettings({ columns, label, onChange, onReset, onClose }: ColumnSettingsProps) {
  const { t } = useI18n();
  const [widths, setWidths] = useState<Record<string, string>>({});
  const moved = useRef<{ key: string; dir: Dir } | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement | null>());

  useEffect(() => {
    const m = moved.current;
    if (!m) return;
    moved.current = null;
    const same = buttons.current.get(`${m.key}:${m.dir}`);
    const other = buttons.current.get(`${m.key}:${m.dir === 'up' ? 'down' : 'up'}`);
    (same && !same.disabled ? same : other)?.focus();
  }, [columns]);

  const change = (next: ColumnPref[]) => {
    moved.current = null;
    onChange(next);
  };
  const move = (key: string, dir: Dir) => {
    onChange(moveColumn(columns, key, dir === 'up' ? -1 : 1));
    moved.current = { key, dir };
  };
  const dropDraft = (key: string) =>
    setWidths((w) => {
      const { [key]: _drop, ...rest } = w;
      return rest;
    });
  const typeWidth = (key: string, raw: string) => {
    setWidths((w) => ({ ...w, [key]: raw }));
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n) && n >= MIN_WIDTH && n <= MAX_WIDTH) change(resizeColumn(columns, key, n));
  };
  const commitWidth = (key: string) => {
    const raw = widths[key];
    if (raw === undefined) return;
    dropDraft(key);
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(n)) return;
    const next = resizeColumn(columns, key, n);
    if (next.find((c) => c.key === key)?.width !== columns.find((c) => c.key === key)?.width) change(next);
  };

  return (
    <Dialog title={t('launchCalendar.columns.settings')} onClose={onClose} testId="lc-column-settings">
      <ul className="lc-colset">
        {columns.map((c, i) => {
          const name = label(c.key);
          return (
            <li key={c.key}>
              <label className="lc-colset-name">
                <input type="checkbox" checked={c.visible} disabled={c.key === 'title'} onChange={() => change(toggleColumn(columns, c.key))} />
                {name}
              </label>
              <button
                ref={(el) => {
                  buttons.current.set(`${c.key}:up`, el);
                }}
                type="button"
                className="btn btn-ghost"
                aria-label={t('launchCalendar.columns.moveUp', { column: name })}
                disabled={i === 0}
                onClick={() => move(c.key, 'up')}
              >
                <span aria-hidden="true">↑</span>
              </button>
              <button
                ref={(el) => {
                  buttons.current.set(`${c.key}:down`, el);
                }}
                type="button"
                className="btn btn-ghost"
                aria-label={t('launchCalendar.columns.moveDown', { column: name })}
                disabled={i === columns.length - 1}
                onClick={() => move(c.key, 'down')}
              >
                <span aria-hidden="true">↓</span>
              </button>
              <input
                type="number"
                className="lc-colset-width"
                aria-label={t('launchCalendar.columns.width', { column: name })}
                min={MIN_WIDTH}
                max={MAX_WIDTH}
                step={WIDTH_STEP}
                value={widths[c.key] ?? String(c.width)}
                onChange={(e) => typeWidth(c.key, e.target.value)}
                onBlur={() => commitWidth(c.key)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitWidth(c.key);
                  }
                }}
              />
            </li>
          );
        })}
      </ul>
      <div className="lc-dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onReset}>
          {t('launchCalendar.columns.reset')}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          {t('launchCalendar.close')}
        </button>
      </div>
    </Dialog>
  );
}
