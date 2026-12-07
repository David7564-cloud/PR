import { useEffect, useRef } from 'react';
import { Dialog } from '@shared/components/Dialog';
import { useI18n } from '@shared/i18n/I18nProvider';

export interface TileSettingsProps {
  /** 지금 보이는 칸(순서대로). */
  value: readonly string[];
  /** 고를 수 있는 칸 전체. */
  keys: readonly string[];
  label: (key: string) => string;
  onChange: (next: string[]) => void;
  onReset: () => void;
  onClose: () => void;
}

type Target = 'check' | 'up' | 'down';

/**
 * 카드에 보일 칸과 순서. 켠 칸이 먼저(순서대로), 끈 칸은 그 뒤에 보인다. 켜면 맨 뒤에 붙는다.
 * 한 목록에 같은 키로 그려 켜고 끌 때 체크 상자가 다시 만들어지지 않게 하고, 바뀐 뒤 포커스는 그 칸의 체크 상자에 남는다.
 * 옮긴 뒤 포커스는 그 칸의 같은 버튼에 남고, 그 버튼이 잠기면(맨 위·맨 아래) 반대 방향 버튼으로 간다(ColumnSettings 와 같다).
 */
export function TileSettings({ value, keys, label, onChange, onReset, onClose }: TileSettingsProps) {
  const { t } = useI18n();
  const pending = useRef<{ key: string; target: Target } | null>(null);
  const nodes = useRef(new Map<string, HTMLInputElement | HTMLButtonElement | null>());
  const keep = (key: string, target: Target) => (el: HTMLInputElement | HTMLButtonElement | null) => {
    nodes.current.set(`${key}:${target}`, el);
  };

  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    const node = (target: Target) => nodes.current.get(`${p.key}:${target}`) ?? null;
    if (p.target === 'check') {
      node('check')?.focus();
      return;
    }
    const same = node(p.target);
    const other = node(p.target === 'up' ? 'down' : 'up');
    (same && !(same as HTMLButtonElement).disabled ? same : other)?.focus();
  }, [value]);

  const change = (next: string[], key: string, target: Target) => {
    pending.current = { key, target };
    onChange(next);
  };
  const move = (key: string, i: number, delta: -1 | 1) => {
    const next = [...value];
    [next[i], next[i + delta]] = [next[i + delta], next[i]];
    change(next, key, delta < 0 ? 'up' : 'down');
  };
  const order = [...value, ...keys.filter((k) => !value.includes(k))];
  return (
    <Dialog title={t('launchCalendar.tile.settings')} onClose={onClose} testId="lc-tile-settings">
      <ul className="lc-colset">
        {order.map((k) => {
          const i = value.indexOf(k);
          const on = i >= 0;
          return (
            <li key={k}>
              <label className="lc-colset-name">
                <input
                  ref={keep(k, 'check')}
                  type="checkbox"
                  checked={on}
                  onChange={() => change(on ? value.filter((x) => x !== k) : [...value, k], k, 'check')}
                />
                {label(k)}
              </label>
              {on && (
                <>
                  <button
                    ref={keep(k, 'up')}
                    type="button"
                    className="btn btn-ghost"
                    aria-label={t('launchCalendar.tile.moveUp', { field: label(k) })}
                    disabled={i === 0}
                    onClick={() => move(k, i, -1)}
                  >
                    <span aria-hidden="true">↑</span>
                  </button>
                  <button
                    ref={keep(k, 'down')}
                    type="button"
                    className="btn btn-ghost"
                    aria-label={t('launchCalendar.tile.moveDown', { field: label(k) })}
                    disabled={i === value.length - 1}
                    onClick={() => move(k, i, 1)}
                  >
                    <span aria-hidden="true">↓</span>
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <div className="lc-dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onReset}>
          {t('launchCalendar.tile.reset')}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          {t('launchCalendar.close')}
        </button>
      </div>
    </Dialog>
  );
}
