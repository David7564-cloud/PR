// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { Ranking } from '../src/Ranking';
import { CATALOG, row } from './helpers';

const ROWS = [row('2026-06-01', 'ttl-001', 'mkt-1', 200), row('2026-06-02', 'ttl-001', 'mkt-1', 150, 3), row('2026-06-02', 'ttl-002', 'mkt-2', 50, 2)];

function renderRanking() {
  render(
    <I18nProvider>
      <Ranking rows={ROWS} catalog={CATALOG} asOf="2026-06-02" period={7} seed={42} />
    </I18nProvider>,
  );
}
const firstNames = () => screen.getAllByRole('row').slice(1).map((r) => r.querySelectorAll('td')[1]?.textContent);

afterEach(() => vi.restoreAllMocks());

describe('Ranking', () => {
  it('금액 내림차순으로 시작하고, 머리글로 정렬을 바꾼다', () => {
    renderRanking();
    expect(screen.getByRole('table', { name: '콘텐츠 랭킹 (2026-05-27 ~ 2026-06-02)' })).toBeTruthy();
    expect(firstNames()).toEqual(['Project Tide 01', 'Project Ember 02']);
    fireEvent.click(screen.getByRole('button', { name: /금액\(가상\)/ }));
    expect(firstNames()).toEqual(['Project Ember 02', 'Project Tide 01']);
  });
  it('검색: 이름·파트너, 결과 없으면 빈 상태', () => {
    renderRanking();
    fireEvent.change(screen.getByRole('searchbox', { name: '콘텐츠·파트너 검색' }), { target: { value: 'rook' } });
    expect(firstNames()).toEqual(['Project Ember 02']);
    expect(screen.getByTestId('ra-ranking-count').textContent).toBe('1개 콘텐츠 · 2026-05-27 ~ 2026-06-02');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.getByTestId('empty-state').textContent).toContain('조건에 맞는 콘텐츠가 없습니다');
    expect((screen.getByRole('button', { name: '랭킹 CSV 내보내기' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('CSV 내보내기: 검색 결과만, 시드·기간이 든 파일 이름', () => {
    renderRanking();
    const blobs: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (b: Blob) => {
        blobs.push(b);
        return 'blob:test';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => {} });
    let name = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      name = this.download;
    });
    fireEvent.click(screen.getByRole('button', { name: '랭킹 CSV 내보내기' }));
    expect(name).toBe('revenue-analytics-ranking-seed-42-2026-05-27-2026-06-02.csv');
    expect(blobs).toHaveLength(1);
    expect(blobs[0].size).toBeGreaterThan(100);
  });
});
