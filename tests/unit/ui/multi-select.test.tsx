// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { filterOptions, MultiSelect, toggleValue, type MultiOption } from '@shared/components/MultiSelect';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const OPTS: MultiOption[] = [
  { value: 'p-1', label: 'Alpha' },
  { value: 'p-2', label: 'Beta' },
  { value: 'p-3', label: 'Gamma' },
];

function Host({ initial = [] }: { initial?: string[] }) {
  const [v, setV] = useState<string[]>(initial);
  return (
    <I18nProvider>
      <MultiSelect label="파트너" options={OPTS} value={v} onChange={setV} />
      <output data-testid="v">{v.join(',')}</output>
    </I18nProvider>
  );
}
const box = () => screen.getByRole('combobox', { name: '파트너' });

describe('MultiSelect 순수 함수', () => {
  it('toggleValue 는 선택지 순서를 따른다', () => {
    expect(toggleValue(['p-3'], 'p-1', OPTS)).toEqual(['p-1', 'p-3']);
    expect(toggleValue(['p-1'], 'p-1', OPTS)).toEqual([]);
  });
  it('filterOptions 는 라벨·값에서 대소문자 없이 찾는다', () => {
    expect(filterOptions(OPTS, ' be ').map((o) => o.value)).toEqual(['p-2']);
    expect(filterOptions(OPTS, 'P-3').map((o) => o.value)).toEqual(['p-3']);
    expect(filterOptions(OPTS, '')).toHaveLength(3);
  });
});

describe('MultiSelect 콤보박스', () => {
  it('아래 화살표로 열고, 위아래로 옮기고, Enter 로 고르고, Esc 로 닫는다', () => {
    render(<Host />);
    expect(box().getAttribute('aria-expanded')).toBe('false');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(box().getAttribute('aria-expanded')).toBe('true');
    const options = screen.getAllByRole('option');
    expect(box().getAttribute('aria-activedescendant')).toBe(options[0].id);
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(box().getAttribute('aria-activedescendant')).toBe(options[1].id);
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(screen.getByTestId('v').textContent).toBe('p-2');
    expect(screen.getByRole('option', { name: 'Beta' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(box().getAttribute('aria-expanded')).toBe('false');
  });
  it('입력하면 선택지가 좁혀지고, 없으면 안내 문구', () => {
    render(<Host />);
    fireEvent.change(box(), { target: { value: 'gam' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Gamma']);
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(screen.getByTestId('v').textContent).toBe('p-3');
    fireEvent.change(box(), { target: { value: 'zzz' } });
    expect(screen.getByText('일치하는 항목이 없습니다')).toBeTruthy();
  });
  it('요약은 자리표시와 읽기용 설명에 같이 두고, 지우기 버튼으로 비운다', () => {
    render(<Host initial={['p-1', 'p-3']} />);
    expect(box().getAttribute('placeholder')).toBe('2개 선택');
    expect(document.getElementById(box().getAttribute('aria-describedby')!)?.textContent).toBe('2개 선택');
    fireEvent.click(screen.getByRole('button', { name: '파트너 선택 지우기' }));
    expect(screen.getByTestId('v').textContent).toBe('');
    expect(box().getAttribute('placeholder')).toBe('전체');
  });
  it('선택 지우기(×)를 누르면 버튼이 사라져도 포커스는 입력칸으로 간다', () => {
    render(<Host initial={['p-1']} />);
    const clear = screen.getByRole('button', { name: '파트너 선택 지우기' });
    clear.focus();
    fireEvent.click(clear);
    expect(screen.queryByRole('button', { name: '파트너 선택 지우기' })).toBeNull();
    expect(document.activeElement).toBe(box());
    expect(box().getAttribute('aria-expanded')).toBe('false');
  });
  it('마우스로 고를 때 입력 포커스를 빼앗지 않는다', () => {
    render(<Host />);
    fireEvent.click(box());
    const beta = screen.getByRole('option', { name: 'Beta' });
    expect(fireEvent.mouseDown(beta)).toBe(false);
    fireEvent.click(beta);
    expect(screen.getByTestId('v').textContent).toBe('p-2');
  });
});

describe('MultiSelect 보강', () => {
  it('활성 옵션이 바뀌면 그 옵션을 보이는 곳으로 스크롤한다', () => {
    const spy = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = spy;
    try {
      render(<Host />);
      fireEvent.keyDown(box(), { key: 'ArrowDown' });
      fireEvent.keyDown(box(), { key: 'ArrowDown' });
      expect(spy).toHaveBeenCalledWith({ block: 'nearest' });
      expect(spy.mock.contexts.at(-1)).toBe(screen.getByRole('option', { name: 'Beta' }));
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
  it('닫힌 상태에서 위 화살표로도 열린다', () => {
    render(<Host />);
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    expect(box().getAttribute('aria-expanded')).toBe('true');
    expect(box().getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[0].id);
  });
});
