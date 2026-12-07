// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { Card } from '../domain';
import { statsData, StatsView } from '../src/StatsView';
import { makeCard } from './helpers';

const CARDS: Card[] = [
  makeCard({ id: 'card-001', country: 'KR', grade: 's', genre: 'Game', owner: 'Demo Manager A', collab: 'active' }),
  makeCard({ id: 'card-002', country: 'KR', grade: 'b', genre: 'Webtoon', owner: 'Demo Manager B', collab: 'review' }),
  makeCard({ id: 'card-003', country: 'JP', grade: '', genre: 'Game', owner: '', collab: 'review' }),
];

/** 차트 안 대체 표(캡션 = 차트 제목)의 [이름, 첫 값] 행. 닫힌 details 안이라 접근성 트리 대신 DOM 으로 찾는다. */
function rowsOf(root: HTMLElement, title: string): string[][] {
  const table = [...root.querySelectorAll('.chart-data table')].find((t) => t.querySelector('caption')?.textContent === title);
  if (!table) throw new Error(`표 없음: ${title}`);
  return [...table.querySelectorAll('tbody tr')].map((tr) => [tr.querySelector('th')?.textContent ?? '', tr.querySelector('td')?.textContent ?? '']);
}

describe('statsData', () => {
  it('많은 순·빈 값 뒤로, 등급과 협업 상태는 정한 순서', () => {
    expect(statsData(CARDS)).toEqual({
      country: [['KR', 2], ['JP', 1]],
      grade: [['s', 1], ['b', 1], ['', 1]],
      genre: [['Game', 2], ['Webtoon', 1]],
      owner: [['Demo Manager A', 1], ['Demo Manager B', 1], ['', 1]],
      pipeline: [['undecided', 0], ['review', 2], ['active', 1], ['done', 0], ['none', 0]],
    });
  });
});

describe('StatsView', () => {
  it('도넛 2개·막대 3개를 그리고, 값은 화면 이름으로 보인다', () => {
    const { container } = render(
      <I18nProvider>
        <StatsView cards={CARDS} />
      </I18nProvider>,
    );
    expect(screen.getByRole('region', { name: '통계' })).toBeTruthy();
    expect(screen.getByText('지금 조건에 맞는 카드 3장 기준')).toBeTruthy();
    for (const name of ['국가별 카드', '내부 등급별 카드', '장르별 카드', '담당별 카드', '협업 상태 파이프라인']) expect(screen.getByRole('group', { name })).toBeTruthy();
    expect(rowsOf(container, '협업 상태 파이프라인')).toEqual([['미판단', '0장'], ['검토', '2장'], ['진행', '1장'], ['완료', '0장'], ['협업 안 함', '0장']]);
    expect(rowsOf(container, '국가별 카드')).toEqual([['한국', '2장'], ['일본', '1장']]);
    expect(rowsOf(container, '내부 등급별 카드').map(([label]) => label)).toEqual(['S', 'B', '-']);
    expect(rowsOf(container, '장르별 카드').map(([label]) => label)).toEqual(['게임', '웹툰']);
    expect(rowsOf(container, '담당별 카드').map(([label]) => label)).toEqual(['Demo Manager A', 'Demo Manager B', '-']);
  });
  it('카드가 없으면 빈 상태', () => {
    render(
      <I18nProvider>
        <StatsView cards={[]} />
      </I18nProvider>,
    );
    expect(screen.getByText('조건에 맞는 카드가 없습니다')).toBeTruthy();
    expect(screen.queryByRole('group')).toBeNull();
  });
});
