// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { FieldDef, HistoryAction, HistoryEntry } from '../domain';
import { HistoryList } from '../src/HistoryList';

const FIELDS: FieldDef[] = [{ id: 'fld-001', name: 'Platform', type: 'select', options: ['Mobile', 'PC'], hidden: false }];
const entry = (over: Partial<HistoryEntry>): HistoryEntry => ({
  id: 'hist-001', cardId: 'card-001', cardTitle: 'Project Tide 01', at: '2026-06-30T09:05:00.000Z', action: 'update', changes: [], by: 'Demo Manager A', ...over,
});

function renderList(entries: HistoryEntry[], showCard = false) {
  return render(
    <I18nProvider>
      <HistoryList entries={entries} fields={FIELDS} caption="테스트 이력" showCard={showCard} />
    </I18nProvider>,
  );
}

describe('HistoryList', () => {
  it('시각·작업·바뀐 내용·바꾼 사람을 화면 이름으로 보이고, 바꾼 사람이 빈 값이면 자동수집', () => {
    renderList([
      entry({ id: 'hist-002', changes: [{ field: 'collab', from: 'undecided', to: 'active' }] }),
      entry({ id: 'hist-001', at: '2026-06-29T09:00:00.000Z', action: 'merge', by: '', changes: [{ field: 'date', from: '', to: '2026-07-05' }, { field: 'custom:fld-001', from: '', to: 'PC' }] }),
    ]);
    expect(screen.getByRole('table', { name: '테스트 이력' })).toBeTruthy();
    const rows = screen.getAllByTestId('lc-history-entry');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('2026-06-30 09:05');
    expect(within(rows[0]).getByText('고침')).toBeTruthy();
    expect(within(rows[0]).getByText('협업 상태: 미판단 → 진행')).toBeTruthy();
    expect(within(rows[0]).getByText('Demo Manager A')).toBeTruthy();
    expect(within(rows[1]).getByText('병합')).toBeTruthy();
    expect(within(rows[1]).getByText('공개 예정일: - → 2026-07-05')).toBeTruthy();
    expect(within(rows[1]).getByText('Platform: - → PC')).toBeTruthy();
    expect(within(rows[1]).getByText('자동수집')).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: '카드' })).toBeNull();
  });
  it('지운 사용자 정의 필드(지금 필드 목록에 없음)의 변경은 키 대신 "삭제된 필드" 로 보인다', () => {
    renderList([entry({ changes: [{ field: 'custom:fld-009', from: '1200', to: '' }] })]);
    const row = screen.getByTestId('lc-history-entry');
    expect(within(row).getByText('삭제된 필드: 1200 → -')).toBeTruthy();
    expect(row.textContent).not.toContain('custom:fld-009');
  });
  it('작업 5종의 이름이 모두 있고, 카드 열은 요청할 때만 보인다', () => {
    const actions: HistoryAction[] = ['create', 'update', 'delete', 'merge', 'restore'];
    renderList(actions.map((action, i) => entry({ id: `hist-00${i + 1}`, action })), true);
    expect(screen.getAllByTestId('lc-history-entry').map((r) => r.getAttribute('data-action'))).toEqual(actions);
    for (const name of ['만듦', '고침', '지움', '병합', '되돌림']) expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: '카드' })).toBeTruthy();
    expect(screen.getAllByText('Project Tide 01')).toHaveLength(5);
  });
  it('이력이 없으면 안내 문구', () => {
    renderList([]);
    expect(screen.getByText('변경 이력이 없습니다')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
