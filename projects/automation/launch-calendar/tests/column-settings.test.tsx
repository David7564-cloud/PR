// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { ColumnSettings } from '../src/ColumnSettings';
import type { ColumnPref } from '../src/listModel';

const COLS: ColumnPref[] = [
  { key: 'title', visible: true, width: 220 },
  { key: 'owner', visible: true, width: 140 },
  { key: 'note', visible: false, width: 140 },
];
const NAMES: Record<string, string> = { title: '콘텐츠명', owner: '담당', note: '메모' };

function setup() {
  const onChange = vi.fn();
  const onReset = vi.fn();
  const onClose = vi.fn();
  render(
    <I18nProvider>
      <ColumnSettings columns={COLS} label={(k) => NAMES[k]} onChange={onChange} onReset={onReset} onClose={onClose} />
    </I18nProvider>,
  );
  return { onChange, onReset, onClose };
}

describe('ColumnSettings', () => {
  it('보이기 체크·순서 버튼·폭 입력이 바로 바뀐 설정을 알린다', () => {
    const { onChange } = setup();
    expect(screen.getByRole('dialog', { name: '열 설정' })).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: '콘텐츠명' }) as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: '메모' }));
    expect(onChange).toHaveBeenLastCalledWith([COLS[0], COLS[1], { ...COLS[2], visible: true }]);
    expect((screen.getByRole('button', { name: '위로: 콘텐츠명' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '아래로: 콘텐츠명' }));
    expect(onChange).toHaveBeenLastCalledWith([COLS[1], COLS[0], COLS[2]]);
    fireEvent.change(screen.getByRole('spinbutton', { name: '폭(px): 담당' }), { target: { value: '300' } });
    expect(onChange).toHaveBeenLastCalledWith([COLS[0], { ...COLS[1], width: 300 }, COLS[2]]);
  });
  it('기본값·닫기', () => {
    const { onReset, onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: '기본값으로' }));
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ColumnSettings 포커스·폭 입력', () => {
  function Stateful({ seen }: { seen: ColumnPref[][] }) {
    const [cols, setCols] = useState<ColumnPref[]>(COLS);
    return (
      <ColumnSettings
        columns={cols}
        label={(k) => NAMES[k]}
        onChange={(n) => {
          seen.push(n);
          setCols(n);
        }}
        onReset={() => {}}
        onClose={() => {}}
      />
    );
  }
  function renderStateful() {
    const seen: ColumnPref[][] = [];
    render(
      <I18nProvider>
        <Stateful seen={seen} />
      </I18nProvider>,
    );
    return seen;
  }

  it('맨 아래 열의 "아래로" 는 잠겨 있다', () => {
    setup();
    expect((screen.getByRole('button', { name: '아래로: 메모' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '아래로: 담당' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('옮긴 뒤 포커스는 같은 열의 같은 버튼에 남고, 그 버튼이 잠기면 반대 방향 버튼으로 간다', () => {
    renderStateful();
    const down = screen.getByRole('button', { name: '아래로: 콘텐츠명' });
    down.focus();
    fireEvent.click(down);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '아래로: 콘텐츠명' }));
    fireEvent.click(screen.getByRole('button', { name: '아래로: 콘텐츠명' }));
    // 맨 아래가 되어 "아래로" 가 잠기면 "위로" 로.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '위로: 콘텐츠명' }));
    // 지금 순서: 담당, 메모, 콘텐츠명. 메모를 위로 옮기면 맨 위가 되어 "위로" 가 잠기므로 "아래로" 로.
    const up = screen.getByRole('button', { name: '위로: 메모' });
    up.focus();
    fireEvent.click(up);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '아래로: 메모' }));
  });
  it('폭은 한 자씩 쳐도 중간값(2, 25)을 알리지 않고 250 이 되며, 빈 칸은 허용하다 포커스 이탈 때 되돌린다', () => {
    const seen = renderStateful();
    const input = () => screen.getByRole('spinbutton', { name: '폭(px): 담당' }) as HTMLInputElement;
    fireEvent.change(input(), { target: { value: '' } });
    expect(input().value).toBe('');
    fireEvent.change(input(), { target: { value: '2' } });
    fireEvent.change(input(), { target: { value: '25' } });
    fireEvent.change(input(), { target: { value: '250' } });
    expect(input().value).toBe('250');
    expect(seen.map((c) => c[1].width)).toEqual([250]);
    fireEvent.change(input(), { target: { value: '' } });
    fireEvent.blur(input());
    expect(input().value).toBe('250');
    expect(seen).toHaveLength(1);
  });
  it('범위 밖 폭은 포커스 이탈·Enter 때 잘라서 적용한다', () => {
    const seen = renderStateful();
    const input = () => screen.getByRole('spinbutton', { name: '폭(px): 담당' }) as HTMLInputElement;
    fireEvent.change(input(), { target: { value: '9' } });
    expect(seen).toHaveLength(0);
    fireEvent.blur(input());
    expect(seen.at(-1)?.[1].width).toBe(60);
    expect(input().value).toBe('60');
    fireEvent.change(input(), { target: { value: '9999' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(seen.at(-1)?.[1].width).toBe(480);
    expect(input().value).toBe('480');
  });
});
