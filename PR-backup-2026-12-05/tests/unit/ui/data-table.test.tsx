// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable, sortRows, type Column } from '@shared/components/DataTable';
import { I18nProvider } from '@shared/i18n/I18nProvider';

interface Row { id: string; name: string; n: number }
const rows: Row[] = [
  { id: 'a', name: '나', n: 10 },
  { id: 'b', name: '가', n: 2 },
  { id: 'c', name: '다', n: 33 },
];
const columns: Column<Row>[] = [
  { key: 'name', header: '이름', sortValue: (r) => r.name },
  { key: 'n', header: '값', sortValue: (r) => r.n, align: 'right' },
  { key: 'id', header: '코드', render: (r) => <code>{r.id}</code> },
];

describe('sortRows', () => {
  it('숫자·문자 정렬, 정렬 없음·정렬 불가 열은 원래 순서', () => {
    expect(sortRows(rows, columns, { key: 'n', dir: 'asc' }).map((r) => r.id)).toEqual(['b', 'a', 'c']);
    expect(sortRows(rows, columns, { key: 'name', dir: 'desc' }).map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect(sortRows(rows, columns, null).map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(sortRows(rows, columns, { key: 'id', dir: 'asc' }).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('DataTable', () => {
  it('머리글 버튼으로 정렬을 바꾸고 aria-sort 로 알린다', () => {
    render(<DataTable caption="표" columns={columns} rows={rows} rowKey={(r) => r.id} />);
    expect(screen.getByRole('table', { name: '표' })).toBeTruthy();
    const header = screen.getByRole('columnheader', { name: /값/ });
    expect(header.getAttribute('aria-sort')).toBeNull();
    const firstCells = () => screen.getAllByRole('row').slice(1).map((r) => r.querySelector('td')?.textContent);
    fireEvent.click(screen.getByRole('button', { name: /값/ }));
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    expect(firstCells()).toEqual(['가', '나', '다']);
    fireEvent.click(screen.getByRole('button', { name: /값/ }));
    expect(header.getAttribute('aria-sort')).toBe('descending');
    expect(firstCells()).toEqual(['다', '나', '가']);
    expect(screen.getByRole('columnheader', { name: /이름/ }).getAttribute('aria-sort')).toBeNull();
    expect(screen.getByRole('columnheader', { name: '코드' }).getAttribute('aria-sort')).toBeNull();
  });
  it('초기 정렬', () => {
    render(<DataTable caption="표" columns={columns} rows={rows} rowKey={(r) => r.id} initialSort={{ key: 'n', dir: 'desc' }} />);
    expect(screen.getAllByRole('row')[1].querySelector('td')?.textContent).toBe('다');
  });
  it('빈 데이터는 기본 빈 상태 또는 지정한 노드', () => {
    const { unmount } = render(
      <I18nProvider>
        <DataTable caption="표" columns={columns} rows={[]} rowKey={(r) => r.id} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('empty-state')).toBeTruthy();
    expect(screen.getByText('표')).toBeTruthy();
    unmount();
    render(<DataTable caption="표" columns={columns} rows={[]} rowKey={(r) => r.id} empty={<p>없음</p>} />);
    expect(screen.getByText('없음')).toBeTruthy();
    expect(screen.getByText('표')).toBeTruthy();
  });
  it('NaN 값은 방향과 관계없이 맨 뒤, readonly 열 배열도 받는다', () => {
    const withNaN: Row[] = [...rows, { id: 'z', name: '라', n: Number.NaN }];
    const cols: readonly Column<Row>[] = columns;
    expect(sortRows(withNaN, cols, { key: 'n', dir: 'asc' }).map((r) => r.id)).toEqual(['b', 'a', 'c', 'z']);
    expect(sortRows(withNaN, cols, { key: 'n', dir: 'desc' }).map((r) => r.id)).toEqual(['c', 'a', 'b', 'z']);
    render(<DataTable caption="읽기 전용" columns={cols} rows={rows} rowKey={(r) => r.id} />);
    expect(screen.getByRole('table', { name: '읽기 전용' })).toBeTruthy();
  });
});
