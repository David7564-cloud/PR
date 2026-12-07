// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { Card } from '../domain';
import { CardPanel } from '../src/CardPanel';
import { DEFAULT_TILE } from '../src/CardTile';
import { makeCard } from './helpers';

const CARDS: Card[] = [
  makeCard({ id: 'card-001', collab: 'active', source: 'store' }),
  makeCard({ id: 'card-002', collab: 'review', source: 'store' }),
  makeCard({ id: 'card-003', collab: 'none', source: 'news' }),
  makeCard({ id: 'card-004', collab: 'undecided', source: 'manual', date: '' }),
  makeCard({ id: 'card-005', collab: 'review', source: 'news', productId: '' }),
];

function renderPanel(cards: Card[]) {
  return render(
    <I18nProvider>
      <CardPanel cards={cards} today="2026-06-30" fields={[]} onOpen={vi.fn()} onPatch={vi.fn()} />
    </I18nProvider>,
  );
}
const segment = (s: string) => document.querySelector<HTMLElement>(`[data-segment="${s}"]`)!;
const tileIds = (el: HTMLElement) => within(el).queryAllByTestId('lc-tile').map((t) => t.getAttribute('data-card-id'));

afterEach(() => localStorage.clear());

describe('CardPanel', () => {
  it('구간 3개 순서와 묶음 배정', () => {
    renderPanel(CARDS);
    const region = screen.getByRole('region', { name: '카드 패널' });
    expect([...region.querySelectorAll('[data-segment]')].map((e) => e.getAttribute('data-segment'))).toEqual(['curated', 'auto', 'skip']);
    expect(tileIds(segment('curated'))).toEqual(['card-001', 'card-004']);
    expect(tileIds(segment('auto'))).toEqual(['card-002', 'card-005']);
    expect(tileIds(segment('skip'))).toEqual(['card-003']);
    const undated = segment('curated').querySelector<HTMLElement>('[data-group="undated"]')!;
    expect(tileIds(undated)).toEqual(['card-004']);
    const pending = segment('auto').querySelector<HTMLElement>('[data-group="pending-entry"]')!;
    expect(tileIds(pending)).toEqual(['card-005']);
  });
  it('묶음을 접고 펼친다', () => {
    renderPanel(CARDS);
    const toggle = within(segment('auto')).getByRole('button', { name: /공개 예정/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)?.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)?.hidden).toBe(false);
  });
  it('협업 상태가 진행으로 바뀌면 자동수집에서 큐레이션 구간으로 옮긴다', () => {
    const { rerender } = renderPanel(CARDS);
    expect(tileIds(segment('auto'))).toContain('card-002');
    rerender(
      <I18nProvider>
        <CardPanel cards={CARDS.map((c) => (c.id === 'card-002' ? { ...c, collab: 'active' } : c))} today="2026-06-30" fields={[]} onOpen={vi.fn()} onPatch={vi.fn()} />
      </I18nProvider>,
    );
    expect(tileIds(segment('curated'))).toContain('card-002');
    expect(tileIds(segment('auto'))).not.toContain('card-002');
  });
  it('카드 표시 맞춤은 브라우저에 저장된다', () => {
    renderPanel(CARDS);
    fireEvent.click(screen.getByRole('button', { name: '카드 표시 맞춤' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '파트너' }));
    expect(JSON.parse(localStorage.getItem('launch-calendar:tile-fields') ?? '[]')).toContain('partner');
    expect(screen.getAllByTestId('lc-tile')[0].querySelector('[data-field="partner"]')).not.toBeNull();
  });
  it('이름 있는 영역은 패널 하나이고, 구간은 제목과 장수로 나눈다', () => {
    renderPanel(CARDS);
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['카드 패널']);
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['큐레이션 2장', '자동수집 2장', '협업 안 함 1장']);
  });
  it('묶음 장수와 빈 묶음 안내, 접기는 구간마다 따로', () => {
    renderPanel(CARDS);
    const curatedUpcoming = within(segment('curated')).getByRole('button', { name: /공개 예정/ });
    expect(curatedUpcoming.textContent).toBe('공개 예정 (1)');
    const empty = segment('curated').querySelector<HTMLElement>('[data-group="needs-early"]')!;
    expect(within(empty).getByText('카드 없음')).toBeTruthy();
    const autoUpcoming = within(segment('auto')).getByRole('button', { name: /공개 예정/ });
    fireEvent.click(autoUpcoming);
    expect(autoUpcoming.getAttribute('aria-expanded')).toBe('false');
    expect(curatedUpcoming.getAttribute('aria-expanded')).toBe('true');
  });
  it('카드 표시 맞춤: 켜고 끄거나 옮긴 뒤에도 포커스가 같은 칸에 남고, 기본값으로 되돌린다', () => {
    renderPanel(CARDS);
    fireEvent.click(screen.getByRole('button', { name: '카드 표시 맞춤' }));
    const partner = screen.getByRole('checkbox', { name: '파트너' }) as HTMLInputElement;
    partner.focus();
    fireEvent.click(partner);
    expect(screen.getByRole('checkbox', { name: '파트너' })).toBe(partner);
    expect(partner.checked).toBe(true);
    expect(document.activeElement).toBe(partner);
    const grade = screen.getByRole('checkbox', { name: '내부 등급' }) as HTMLInputElement;
    grade.focus();
    fireEvent.click(grade);
    expect(screen.getByRole('checkbox', { name: '내부 등급' })).toBe(grade);
    expect(grade.checked).toBe(false);
    expect(document.activeElement).toBe(grade);
    // 지금 순서: 협업 상태, 지원 항목, 출처, 담당, 공개 예정일, 파트너
    const down = screen.getByRole('button', { name: '아래로: 공개 예정일' });
    down.focus();
    fireEvent.click(down);
    expect(JSON.parse(localStorage.getItem('launch-calendar:tile-fields') ?? '[]')).toEqual(['collab', 'supports', 'source', 'owner', 'partner', 'date']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '위로: 공개 예정일' }));
    const up = screen.getByRole('button', { name: '위로: 담당' });
    up.focus();
    fireEvent.click(up);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '위로: 담당' }));
    fireEvent.click(screen.getByRole('button', { name: '기본값으로' }));
    expect(JSON.parse(localStorage.getItem('launch-calendar:tile-fields') ?? '[]')).toEqual([...DEFAULT_TILE]);
    expect(screen.getByRole('dialog', { name: '카드 표시 맞춤' })).toBeTruthy();
  });
});

describe('CardPanel 구간 요약과 띠 안내', () => {
  it('머리 아래 구간 요약: 구간마다 장수를 보이고, 누르면 그 구간 제목으로 포커스를 옮긴다', () => {
    renderPanel(CARDS);
    const bar = screen.getByRole('group', { name: '구간 바로 가기' });
    const buttons = within(bar).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['큐레이션 2', '자동수집 2', '협업 안 함 1']);
    fireEvent.click(within(bar).getByRole('button', { name: '자동수집 2' }));
    const heading = within(segment('auto')).getByRole('heading', { level: 3 });
    expect(document.activeElement).toBe(heading);
    expect(heading.getAttribute('tabindex')).toBe('-1');
  });
  it('왼쪽 띠 안내: 지난 정도 3단계와 이 데모에서 정한 값이라는 표시', () => {
    renderPanel(CARDS);
    const legend = screen.getByTestId('lc-band-legend');
    expect(legend.textContent).toContain('이 데모에서 정한 값');
    expect([...legend.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['1~7일 지남', '8~30일 지남', '30일 넘게 지남']);
    expect([...legend.querySelectorAll('li > span[aria-hidden]')].map((e) => e.className)).toEqual([
      'lc-band-swatch lc-band-1', 'lc-band-swatch lc-band-2', 'lc-band-swatch lc-band-3',
    ]);
  });
});

