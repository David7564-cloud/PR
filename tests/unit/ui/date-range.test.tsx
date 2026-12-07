// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DateRange, nextRange, type DatePreset, type DateRangeValue } from '@shared/components/DateRange';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const CUR = { from: '2026-06-01', to: '2026-06-20' };
const PRESETS: DatePreset[] = [
  { key: '1w', label: '1주', range: { from: '2026-06-24', to: '2026-06-30' } },
  { key: '1m', label: '1달', range: { from: '2026-06-01', to: '2026-06-30' } },
];

describe('nextRange', () => {
  it('한 칸을 바꾸고, 시작이 종료보다 늦으면 다른 쪽을 맞춘다', () => {
    expect(nextRange(CUR, 'from', '2026-06-10', '2026-01-01', '2026-06-30')).toEqual({ from: '2026-06-10', to: '2026-06-20' });
    expect(nextRange(CUR, 'from', '2026-06-25', '2026-01-01', '2026-06-30')).toEqual({ from: '2026-06-25', to: '2026-06-25' });
    expect(nextRange(CUR, 'to', '2026-05-01', '2026-01-01', '2026-06-30')).toEqual({ from: '2026-05-01', to: '2026-05-01' });
  });
  it('범위 밖은 자르고, 잘못된 값은 null', () => {
    expect(nextRange(CUR, 'to', '2027-01-01', '2026-01-01', '2026-06-30')).toEqual({ from: '2026-06-01', to: '2026-06-30' });
    expect(nextRange(CUR, 'from', '2025-01-01', '2026-01-01', '2026-06-30')).toEqual({ from: '2026-01-01', to: '2026-06-20' });
    expect(nextRange(CUR, 'from', '', '2026-01-01', '2026-06-30')).toBeNull();
  });
});

describe('DateRange', () => {
  it('날짜 입력은 프리셋 없이, 프리셋 칩은 그 키와 함께 알린다', () => {
    const onChange = vi.fn();
    render(
      <I18nProvider>
        <DateRange value={CUR} min="2026-01-01" max="2026-06-30" presets={PRESETS} activePreset="1m" onChange={onChange} />
      </I18nProvider>,
    );
    expect(screen.getByRole('group', { name: '기간' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-06-10' } });
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-06-10', to: '2026-06-20' }, null);
    expect(screen.getByRole('button', { name: '1달' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '1주' }));
    expect(onChange).toHaveBeenLastCalledWith(PRESETS[0].range, '1w');
    fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});

describe('DateRange 연도 입력 중간값', () => {
  it('연도가 1000 미만인 값은 입력 중으로 보고 알리지 않는다', () => {
    const onChange = vi.fn();
    render(
      <I18nProvider>
        <DateRange value={CUR} min="2026-01-01" max="2026-06-30" presets={PRESETS} activePreset={null} onChange={onChange} />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '0002-06-01' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2025-06-01' } });
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-01-01', to: '2026-06-20' }, null);
  });
});

describe('DateRange 키로 한 자씩 입력', () => {
  function setup() {
    const onChange = vi.fn();
    render(
      <I18nProvider>
        <DateRange value={CUR} min="2026-01-01" max="2026-06-30" presets={PRESETS} activePreset="1m" onChange={onChange} />
      </I18nProvider>,
    );
    return { onChange, from: screen.getByLabelText('시작일') as HTMLInputElement, to: screen.getByLabelText('종료일') as HTMLInputElement };
  }
  /** 숫자 키를 누르고 브라우저가 칸 값을 raw 로 바꾼 것처럼 */
  const typeKey = (el: HTMLInputElement, key: string, raw: string) => {
    fireEvent.keyDown(el, { key });
    fireEvent.change(el, { target: { value: raw } });
  };

  it('치는 동안의 중간값(연도 0002)은 알리지 않고 칸에 그대로 두며, Enter 에서 확정한다', () => {
    const { onChange, to } = setup();
    typeKey(to, '2', '0002-06-10');
    expect(onChange).not.toHaveBeenCalled();
    expect(to.value).toBe('0002-06-10');
    typeKey(to, '6', '2026-06-10');
    expect(onChange).not.toHaveBeenCalled();
    expect(to.value).toBe('2026-06-10');
    fireEvent.keyDown(to, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-06-01', to: '2026-06-10' }, null);
  });

  it('범위 밖 값은 치는 동안 자르지 않고, 칸을 떠날 때(blur) 잘라 확정한다', () => {
    const { onChange, to } = setup();
    typeKey(to, '7', '2027-01-01');
    expect(onChange).not.toHaveBeenCalled();
    expect(to.value).toBe('2027-01-01');
    fireEvent.blur(to);
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-06-01', to: '2026-06-30' }, null);
    expect(to.value).toBe('2026-06-30');
  });

  it('확정할 수 없는 값(빈 값)으로 떠나면 원래 값으로 되돌리고 알리지 않는다', () => {
    const { onChange, from } = setup();
    typeKey(from, 'Backspace', '');
    fireEvent.blur(from);
    expect(onChange).not.toHaveBeenCalled();
    expect(from.value).toBe('2026-06-01');
  });

  it('값을 바꾸지 않고 떠나면 알리지 않는다(프리셋이 풀리지 않는다)', () => {
    const { onChange, from } = setup();
    typeKey(from, '1', '2026-06-01');
    fireEvent.blur(from);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('화살표 키로 바뀐 값은 바로 확정한다', () => {
    const { onChange, from } = setup();
    typeKey(from, '1', '2026-06-11');
    typeKey(from, 'ArrowDown', '2026-06-10');
    expect(onChange).toHaveBeenLastCalledWith({ from: '2026-06-10', to: '2026-06-20' }, null);
  });
});

describe('DateRange 칸 값과 상태 맞춤', () => {
  /** 상태를 들고 있는 부모. 프리셋·초기화로 value 가 밖에서 바뀌는 경우까지 본다. */
  function Host({ init, spy }: { init: DateRangeValue; spy: (v: DateRangeValue, p: string | null) => void }) {
    const [v, setV] = useState(init);
    const [p, setP] = useState<string | null>('1m');
    return (
      <I18nProvider>
        <DateRange value={v} min="2026-01-01" max="2026-06-30" presets={PRESETS} activePreset={p} onChange={(n, k) => { spy(n, k); setV(n); setP(k); }} />
        <button type="button" onClick={() => { setV(init); setP('1m'); }}>reset</button>
        <output data-testid="state">{`${v.from}|${v.to}|${String(p)}`}</output>
      </I18nProvider>
    );
  }
  function setup(init: DateRangeValue = CUR) {
    const spy = vi.fn();
    const r = render(<Host init={init} spy={spy} />);
    return { spy, r, from: screen.getByLabelText('시작일') as HTMLInputElement, to: screen.getByLabelText('종료일') as HTMLInputElement };
  }
  const state = () => screen.getByTestId('state').textContent;
  const typeKey = (el: HTMLInputElement, key: string, raw: string) => {
    fireEvent.keyDown(el, { key });
    fireEvent.change(el, { target: { value: raw } });
  };

  it('치던 중 화살표 키가 버려지는 값(연도 1000 미만)을 내면 칸을 현재 값으로 되돌린다', () => {
    const { spy, to } = setup();
    typeKey(to, '2', '0002-06-20');
    typeKey(to, 'ArrowUp', '0003-06-20');
    expect(to.value).toBe('2026-06-20');
    fireEvent.blur(to);
    expect(to.value).toBe('2026-06-20');
    expect(spy).not.toHaveBeenCalled();
    expect(state()).toBe('2026-06-01|2026-06-20|1m');
  });

  it('치던 중 화살표 키로 잘린 값이 현재 값과 같으면 알리지 않고 칸을 잘린 값으로 맞춘다', () => {
    const { spy, to } = setup({ from: '2026-06-01', to: '2026-06-30' });
    typeKey(to, '7', '2027-06-30');
    typeKey(to, 'ArrowDown', '2027-06-29');
    expect(to.value).toBe('2026-06-30');
    fireEvent.blur(to);
    expect(to.value).toBe('2026-06-30');
    expect(spy).not.toHaveBeenCalled();
    expect(state()).toBe('2026-06-01|2026-06-30|1m');
  });

  it('확정 때 잘린 값이 현재 값과 같으면 알리지 않는다(프리셋이 풀리지 않는다)', () => {
    const { spy, to } = setup({ from: '2026-06-01', to: '2026-06-30' });
    typeKey(to, '7', '2027-06-30');
    fireEvent.blur(to);
    expect(spy).not.toHaveBeenCalled();
    expect(to.value).toBe('2026-06-30');
    expect(state()).toBe('2026-06-01|2026-06-30|1m');
    fireEvent.change(to, { target: { value: '2027-01-01' } });
    expect(spy).not.toHaveBeenCalled();
    expect(to.value).toBe('2026-06-30');
  });

  it('지우기(Backspace) 뒤 중간값은 알리지 않고 칸에 그대로 둔다', () => {
    const { spy, from } = setup();
    typeKey(from, 'Backspace', '0002-06-01');
    expect(spy).not.toHaveBeenCalled();
    expect(from.value).toBe('0002-06-01');
  });

  it.each(['Process', 'Unidentified', '\uFF12'])('IME·가상 키보드 키(%s) 뒤 중간값은 알리지 않고, 칸을 떠날 때 확정한다', (key) => {
    const { spy, to } = setup();
    typeKey(to, key, '0002-06-20');
    expect(spy).not.toHaveBeenCalled();
    expect(to.value).toBe('0002-06-20');
    typeKey(to, key, '2026-06-11');
    expect(spy).not.toHaveBeenCalled();
    fireEvent.blur(to);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith({ from: '2026-06-01', to: '2026-06-11' }, null);
  });

  it('치던 중 칸을 눌러 달력에서 고른 값은 바로 확정한다', () => {
    const { spy, to } = setup();
    typeKey(to, '1', '2026-06-11');
    // 값을 바꾸지 않는 키(칸 사이 이동) 뒤에 칸을 눌러 달력을 연다
    fireEvent.keyDown(to, { key: 'ArrowRight' });
    fireEvent.pointerDown(to);
    fireEvent.change(to, { target: { value: '2026-06-15' } });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith({ from: '2026-06-01', to: '2026-06-15' }, null);
    expect(to.value).toBe('2026-06-15');
    fireEvent.blur(to);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('칸을 눌렀다가 값을 고르지 않고 떠나면 치던 초안을 확정한다', () => {
    const { spy, to } = setup();
    typeKey(to, '1', '2026-06-11');
    fireEvent.pointerDown(to);
    fireEvent.blur(to);
    expect(spy).toHaveBeenLastCalledWith({ from: '2026-06-01', to: '2026-06-11' }, null);
    expect(state()).toBe('2026-06-01|2026-06-11|null');
  });

  it('blur 없이 사라지면(언마운트) 치던 초안은 알리지 않는다', () => {
    const { spy, r, to } = setup();
    typeKey(to, '1', '2026-06-11');
    r.unmount();
    expect(spy).not.toHaveBeenCalled();
  });

  it('프리셋·초기화로 값이 밖에서 바뀌면 칸도 따라간다(치던 초안 포함)', () => {
    const { spy, from, to } = setup();
    typeKey(to, '1', '2026-06-11');
    fireEvent.click(screen.getByRole('button', { name: '1주' }));
    expect(from.value).toBe('2026-06-24');
    expect(to.value).toBe('2026-06-30');
    fireEvent.blur(to);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(state()).toBe('2026-06-24|2026-06-30|1w');
    fireEvent.click(screen.getByRole('button', { name: 'reset' }));
    expect(from.value).toBe('2026-06-01');
    expect(to.value).toBe('2026-06-20');
  });
});
