import { useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { isIsoDate } from '@shared/demo-kit/useQueryState';
import { useI18n } from '@shared/i18n/I18nProvider';

export interface DateRangeValue { from: string; to: string }
export interface DatePreset { key: string; label: string; range: DateRangeValue }
export interface DateRangeProps {
  value: DateRangeValue;
  min: string;
  max: string;
  presets: readonly DatePreset[];
  /** 눌린 프리셋 키. 날짜를 직접 고른 상태면 null. */
  activePreset: string | null;
  /** 날짜를 직접 바꾸면 preset 은 null. */
  onChange: (next: DateRangeValue, preset: string | null) => void;
}

/** 한 칸을 바꾼 새 범위. 잘못된 날짜·빈 값·연도 1000 미만이면 null. min~max 로 자르고, 시작이 종료보다 늦으면 다른 쪽을 맞춘다. */
export function nextRange(cur: DateRangeValue, field: 'from' | 'to', raw: string, min: string, max: string): DateRangeValue | null {
  if (!isIsoDate(raw) || Number(raw.slice(0, 4)) < 1000) return null;
  const v = raw < min ? min : raw > max ? max : raw;
  if (field === 'from') return { from: v, to: cur.to < v ? v : cur.to };
  return { from: cur.from > v ? v : cur.from, to: v };
}

/**
 * 값을 한 단계씩 올리고 내리는 키. 이 키로 바뀐 값은 바로 확정한다.
 * 그 밖의 키(숫자·지우기·IME 의 Process·가상 키보드의 Unidentified 등) 뒤에 바뀐 값은 확정(blur·Enter) 때까지 칸 안 초안으로만 둔다.
 */
const STEP_KEYS: ReadonlySet<string> = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

interface DateFieldProps {
  label: string;
  value: string;
  min: string;
  max: string;
  /** 칸 값을 범위에 반영한다. 반영한(잘린) 값, 반영할 수 없으면 null. */
  apply: (raw: string) => string | null;
}

/**
 * 날짜 칸 하나. 키로 한 자씩 치는 동안에는 바뀐 값을 칸 안 초안(draft)으로만 들고 있다가 blur·Enter 에서 확정한다.
 * 치는 중에 값을 알리면 중간값(연도 0002 등)이 버려지거나 min~max 로 잘려 React 가 칸 값을 되돌리고,
 * 그러면 브라우저의 칸별 입력 버퍼가 비어 다음 글자가 엉뚱한 자리에 들어가기 때문이다.
 * 화살표 키처럼 값을 한 단계씩 바꾸는 키, 칸을 누른 뒤의 달력 선택, 키 입력 없이 바뀐 값(자동 입력)은 바로 확정한다.
 * 확정할 때는 칸을 반영한 값(잘린 값, 반영할 수 없으면 현재 값)으로 맞춰, 칸과 실제 상태가 어긋난 채 남지 않게 한다.
 * blur 없이 사라지면(언마운트) 초안은 확정하지 않고 버린다. 경로 이동으로 사라질 때 알리면 주소에 상태를 쓰는 부모가
 * 이전 경로 기준으로 주소를 다시 써서 사용자를 떠난 화면으로 되돌려 보내기 때문이다.
 */
function DateField({ label, value, min, max, apply }: DateFieldProps) {
  const [draft, setDraft] = useState(value);
  const [prev, setPrev] = useState(value);
  /** 칸 안에 확정하지 않은 초안이 있다. */
  const editing = useRef(false);
  /** 다음 값 변경을 초안으로 둘지(key), 바로 확정할지(now). 변경 하나를 처리하면 now 로 돌아간다. */
  const next = useRef<'key' | 'now'>('now');
  // 밖에서 값이 바뀌면(프리셋·다른 칸이 맞춘 값·초기화) 초안도 따라간다.
  if (prev !== value) {
    setPrev(value);
    setDraft(value);
  }
  /** raw 를 확정하고 칸을 반영한 값으로 맞춘다. 값이 그대로면 알리지 않는다. */
  const settle = (raw: string) => {
    editing.current = false;
    setDraft(raw === value ? value : (apply(raw) ?? value));
  };
  const commit = () => {
    if (editing.current) settle(draft);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      next.current = 'now';
      commit();
    } else next.current = STEP_KEYS.has(e.key) ? 'now' : 'key';
  };
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const mode = next.current;
    next.current = 'now';
    if (mode === 'key') {
      editing.current = true;
      setDraft(raw);
    } else settle(raw);
  };
  return (
    <label className="date-range-field">
      {label}
      <input type="date" value={draft} min={min} max={max} onPointerDown={() => { next.current = 'now'; }} onKeyDown={onKeyDown} onChange={onChange} onBlur={commit} />
    </label>
  );
}

export function DateRange({ value, min, max, presets, activePreset, onChange }: DateRangeProps) {
  const { t } = useI18n();
  const apply = (field: 'from' | 'to') => (raw: string) => {
    const next = nextRange(value, field, raw, min, max);
    if (!next) return null;
    // 잘린 값이 지금과 같으면 알리지 않는다(프리셋이 풀리지 않게).
    if (next.from !== value.from || next.to !== value.to) onChange(next, null);
    return next[field];
  };
  return (
    <fieldset className="date-range">
      <legend>{t('demoKit.dateRange.legend')}</legend>
      <DateField label={t('demoKit.dateRange.from')} value={value.from} min={min} max={max} apply={apply('from')} />
      <DateField label={t('demoKit.dateRange.to')} value={value.to} min={min} max={max} apply={apply('to')} />
      <div className="date-range-presets" role="group" aria-label={t('demoKit.dateRange.presets')}>
        {presets.map((p) => (
          <button key={p.key} type="button" className="chip" aria-pressed={activePreset === p.key} onClick={() => onChange(p.range, p.key)}>
            {p.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
