// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { Lead } from '../domain';
import { LeadTable } from '../src/LeadTable';
import { makeLead } from './helpers';

const LEADS: Lead[] = [
  makeLead({ id: 'cand-001', name: 'Studio Pebble-33' }),
  makeLead({
    id: 'cand-002', name: 'Studio Quill-12', status: 'excluded', excludedBy: 'match', contact: null,
    match: { partnerName: 'Studio Quill-12', score: 1, by: 'name' },
  }),
  makeLead({ id: 'cand-003', name: 'Studio Rook-45', status: 'sent' }),
];

function renderTable(leads: Lead[] = LEADS) {
  const cb = { onOpen: vi.fn(), onExport: vi.fn() };
  render(
    <I18nProvider>
      <LeadTable leads={leads} empty={{ title: 'EMPTY TITLE', body: 'EMPTY BODY' }} {...cb} />
    </I18nProvider>,
  );
  return cb;
}
const EM_DASH = String.fromCharCode(0x2014);
const search = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: '후보 검색' }), { target: { value } });

describe('LeadTable', () => {
  it('단계 칩 숫자와 필터', () => {
    renderTable();
    expect(screen.getByRole('button', { name: '전체 3' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '수집됨 0' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '제외됨 1' }));
    const table = screen.getByRole('table', { name: '후보 목록' });
    expect(within(table).queryByText('Studio Pebble-33')).toBeNull();
    expect(within(table).getByText('Studio Quill-12 · 100%')).toBeTruthy();
    expect(within(table).getByText('없음')).toBeTruthy();
  });
  it('일치 후보·언어가 없는 칸은 em dash 대신 하이픈으로 표시한다', () => {
    renderTable();
    const table = screen.getByRole('table', { name: '후보 목록' });
    expect(table.textContent).not.toContain(EM_DASH);
    expect(within(table).getAllByText('-').length).toBeGreaterThan(0);
  });
  it('검색과 CSV 는 보이는 행만', () => {
    const { onExport } = renderTable();
    search('rook');
    fireEvent.click(screen.getByRole('button', { name: 'CSV 내보내기' }));
    expect(onExport).toHaveBeenCalledWith([LEADS[2]]);
  });
  it('열기 버튼과 상태 배지', () => {
    const { onOpen } = renderTable();
    fireEvent.click(screen.getByRole('button', { name: '열기: Studio Rook-45' }));
    expect(onOpen).toHaveBeenCalledWith(LEADS[2]);
    expect(document.querySelector('[data-lead-id="cand-003"]')?.getAttribute('data-status')).toBe('sent');
    expect(document.querySelector('[data-lead-id="cand-003"]')?.textContent).toBe('발송됨');
  });
  it('후보가 없으면 받은 빈 상태 문구', () => {
    renderTable([]);
    expect(screen.getByText('EMPTY TITLE')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
  it('필터 결과가 없으면 안내하고 CSV 는 비활성', () => {
    renderTable();
    search('zzz-none');
    expect(screen.getByText('조건에 맞는 후보가 없습니다')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'CSV 내보내기' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('제목은 h2, 빈 상태에서도 제목이 있다', () => {
    renderTable([]);
    expect(screen.getByRole('heading', { level: 2, name: '후보 목록' })).toBeTruthy();
  });
  it('확인 필요 구간(0.75~0.9) 유사도는 글자로도 표시한다', () => {
    renderTable([makeLead({ id: 'cand-009', name: 'Studio Aster-08', match: { partnerName: 'Studio Aster-07', score: 0.86, by: 'name' } })]);
    expect(screen.getByText('Studio Aster-07 · 86% · 확인 필요')).toBeTruthy();
  });
});

