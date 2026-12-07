// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { FieldDef } from '../domain';
import { DdayChip } from '../src/Badges';
import { CardTile, DEFAULT_TILE, sanitizeTile, tileKeys } from '../src/CardTile';
import { TileSettings } from '../src/TileSettings';
import { makeCard } from './helpers';

const TODAY = '2026-06-30';
const FIELDS: FieldDef[] = [
  { id: 'fld-001', name: 'Platform', type: 'select', options: ['Mobile'], hidden: false },
  { id: 'fld-002', name: 'Secret', type: 'text', options: [], hidden: true },
];

describe('CardTile', () => {
  it('미판단 카드: N 배지(읽기용 글자), D+n, 지난 정도 띠, 고른 칸을 고른 순서로', () => {
    const card = makeCard({ collab: 'undecided', date: '2026-06-20', owner: 'Demo Manager A', grade: 'a', custom: { 'fld-001': 'Mobile' } });
    render(
      <I18nProvider>
        <CardTile card={card} today={TODAY} fields={FIELDS} tileFields={['owner', 'custom:fld-001', 'grade']} onOpen={vi.fn()} onPatch={vi.fn()} />
      </I18nProvider>,
    );
    const tile = screen.getByTestId('lc-tile');
    expect(tile.className).toContain('lc-band-2');
    expect(tile.getAttribute('data-collab')).toBe('undecided');
    expect(within(tile).getByText('미판단 카드')).toBeTruthy();
    expect(within(tile).getByText('D+10')).toBeTruthy();
    expect([...tile.querySelectorAll('[data-field]')].map((e) => e.getAttribute('data-field'))).toEqual(['owner', 'custom:fld-001', 'grade']);
    expect(within(tile).getByText('Mobile')).toBeTruthy();
  });
  it('배지로 바로 고치고, 제목을 누르면 연다', () => {
    const card = makeCard({ grade: 'b' });
    const onOpen = vi.fn();
    const onPatch = vi.fn();
    render(
      <I18nProvider>
        <CardTile card={card} today={TODAY} fields={[]} tileFields={['grade', 'collab']} onOpen={onOpen} onPatch={onPatch} />
      </I18nProvider>,
    );
    expect(screen.queryByText('미판단 카드')).toBeNull();
    // 동작 변경(#64): 접근 이름에 지금 값
    fireEvent.click(screen.getByRole('button', { name: '내부 등급 바꾸기: Project Tide 01, 지금 B' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'S' }));
    expect(onPatch).toHaveBeenCalledWith(card, { grade: 's' });
    fireEvent.click(screen.getByRole('button', { name: 'Project Tide 01' }));
    expect(onOpen).toHaveBeenCalledWith(card);
  });
  it('저장 값 고치기: 모르는 칸·숨긴 필드·중복은 빼고, 배열이 아니면 기본값', () => {
    expect(tileKeys(FIELDS)).toContain('custom:fld-001');
    expect(tileKeys(FIELDS)).not.toContain('custom:fld-002');
    expect(sanitizeTile(['owner', 'nope', 'owner', 'custom:fld-002', 'date'], FIELDS)).toEqual(['owner', 'date']);
    expect(sanitizeTile('broken', FIELDS)).toEqual([...DEFAULT_TILE]);
    expect(sanitizeTile([], FIELDS)).toEqual([]);
  });
});

describe('CardTile 글자 구분', () => {
  it('제목·D-day·칸 사이에 띄어쓰기를 두어 글자가 붙지 않는다', () => {
    const card = makeCard({ collab: 'undecided', date: '2026-07-03', owner: 'Demo Manager A', grade: 'a', supports: ['banner'], source: 'store' });
    render(
      <I18nProvider>
        <CardTile card={card} today={TODAY} fields={[]} tileFields={['grade', 'collab', 'supports', 'source', 'owner']} onOpen={vi.fn()} onPatch={vi.fn()} />
      </I18nProvider>,
    );
    const tile = screen.getByTestId('lc-tile');
    const text = (tile.textContent ?? '').replace(/\s+/g, ' ').trim();
    expect(text).toBe('N 미판단 카드 Project Tide 01 D-3 A 미판단 배너 스토어 목록 담당 Demo Manager A');
  });
  it('지원 항목이 빈 카드는 카드에서 "지원 없음" 으로 보여 등급의 "-" 와 헷갈리지 않는다', () => {
    const card = makeCard({ grade: '', supports: [] });
    render(
      <I18nProvider>
        <CardTile card={card} today={TODAY} fields={[]} tileFields={['grade', 'supports']} onOpen={vi.fn()} onPatch={vi.fn()} />
      </I18nProvider>,
    );
    const tile = screen.getByTestId('lc-tile');
    expect(tile.querySelector('[data-field="supports"]')?.textContent).toBe('지원 없음');
    expect(tile.querySelector('[data-field="grade"]')?.textContent).toBe('-');
    expect(screen.getByRole('button', { name: '내부 등급 바꾸기: Project Tide 01, 지금 비어 있음' })).toBeTruthy();
  });
});

describe('TileSettings', () => {
  it('켜면 맨 뒤에 붙고, 위로·아래로 순서를 바꾼다', () => {
    const onChange = vi.fn();
    const names: Record<string, string> = { owner: '담당', grade: '내부 등급', date: '공개 예정일' };
    render(
      <I18nProvider>
        <TileSettings value={['owner', 'grade']} keys={['owner', 'grade', 'date']} label={(k) => names[k]} onChange={onChange} onReset={vi.fn()} onClose={vi.fn()} />
      </I18nProvider>,
    );
    expect(screen.getByRole('dialog', { name: '카드 표시 맞춤' })).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: '공개 예정일' }));
    expect(onChange).toHaveBeenLastCalledWith(['owner', 'grade', 'date']);
    fireEvent.click(screen.getByRole('checkbox', { name: '담당' }));
    expect(onChange).toHaveBeenLastCalledWith(['grade']);
    expect((screen.getByRole('button', { name: '위로: 담당' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '아래로: 담당' }));
    expect(onChange).toHaveBeenLastCalledWith(['grade', 'owner']);
    expect(screen.queryByRole('button', { name: '위로: 공개 예정일' })).toBeNull();
  });
});

describe('Badges', () => {
  const chipClass = (date: string) => {
    const view = render(<DdayChip card={{ date }} today={TODAY} />);
    const cls = view.container.querySelector('.lc-dday')?.className;
    view.unmount();
    return cls;
  };
  it('D-day 칩: 오늘부터 7일 뒤까지는 임박, 8일 뒤와 날짜 미정은 보통, 지난 카드는 지남', () => {
    expect(chipClass('2026-06-30')).toBe('lc-dday is-soon');
    expect(chipClass('2026-07-07')).toBe('lc-dday is-soon');
    expect(chipClass('2026-07-08')).toBe('lc-dday');
    expect(chipClass('2026-06-29')).toBe('lc-dday is-late');
    expect(chipClass('')).toBe('lc-dday');
  });
  it('종류는 종류 패치를, 등급·이용 연령은 없음(빈 값)도 보낸다', () => {
    const card = makeCard({ kind: 'release', grade: 'b', ageRating: 'all' });
    const onPatch = vi.fn();
    render(
      <I18nProvider>
        <CardTile card={card} today={TODAY} fields={[]} tileFields={['kind', 'grade', 'ageRating']} onOpen={vi.fn()} onPatch={onPatch} />
      </I18nProvider>,
    );
    // 동작 변경(#64): 접근 이름에 지금 값
    fireEvent.click(screen.getByRole('button', { name: '종류 바꾸기: Project Tide 01, 지금 신규 출시' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '업데이트' }));
    expect(onPatch).toHaveBeenLastCalledWith(card, { kind: 'update' });
    fireEvent.click(screen.getByRole('button', { name: '내부 등급 바꾸기: Project Tide 01, 지금 B' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '-' }));
    expect(onPatch).toHaveBeenLastCalledWith(card, { grade: '' });
    fireEvent.click(screen.getByRole('button', { name: '이용 연령 바꾸기: Project Tide 01, 지금 전체 이용가' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '-' }));
    expect(onPatch).toHaveBeenLastCalledWith(card, { ageRating: '' });
  });
  it('지원 항목은 메뉴를 연 채 여러 개를 고른다', () => {
    const card = makeCard({ supports: [] });
    const onPatch = vi.fn();
    render(
      <I18nProvider>
        <CardTile card={card} today={TODAY} fields={[]} tileFields={['supports']} onOpen={vi.fn()} onPatch={onPatch} />
      </I18nProvider>,
    );
    // 동작 변경(#64): 접근 이름에 지금 값
    fireEvent.click(screen.getByRole('button', { name: '지원 항목 바꾸기: Project Tide 01, 지금 지원 없음' }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '쿠폰' }));
    expect(onPatch).toHaveBeenLastCalledWith(card, { supports: ['coupon'] });
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '배너' }));
    expect(onPatch).toHaveBeenLastCalledWith(card, { supports: ['banner', 'coupon'] });
  });
});

describe('TileSettings 버튼', () => {
  it('맨 아래 칸의 아래로는 잠기고, 기본값으로는 닫지 않고 되돌리기만 알린다', () => {
    const onReset = vi.fn();
    const onClose = vi.fn();
    const names: Record<string, string> = { owner: '담당', grade: '내부 등급' };
    render(
      <I18nProvider>
        <TileSettings value={['owner', 'grade']} keys={['owner', 'grade']} label={(k) => names[k]} onChange={vi.fn()} onReset={onReset} onClose={onClose} />
      </I18nProvider>,
    );
    expect((screen.getByRole('button', { name: '아래로: 내부 등급' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '아래로: 담당' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '기본값으로' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});
