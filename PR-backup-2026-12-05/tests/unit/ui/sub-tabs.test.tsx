// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { SubTabs } from '@shared/components/SubTabs';

function Page() {
  const { tab = 'a' } = useParams();
  return (
    <>
      <SubTabs label="하위 메뉴" panelId="p" current={tab} items={[
        { id: 'a', label: 'A', to: '/x/a' },
        { id: 'b', label: 'B', to: '/x/b' },
        { id: 'c', label: 'C', to: '/x/c' },
      ]} />
      <div role="tabpanel" id="p">패널 {tab}</div>
    </>
  );
}
const setup = () =>
  render(
    <MemoryRouter initialEntries={['/x/a']}>
      <Routes>
        <Route path="/x/:tab" element={<Page />} />
      </Routes>
    </MemoryRouter>,
  );

describe('SubTabs', () => {
  it('현재 탭만 aria-selected·tabIndex 0', () => {
    setup();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
  });
  it('방향키·End 로 이동하고 포커스, 끝에서 오른쪽은 처음으로', () => {
    setup();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'A' }), { key: 'ArrowRight' });
    expect(screen.getByText('패널 b')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('B');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'B' }), { key: 'End' });
    expect(screen.getByText('패널 c')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'C' }), { key: 'ArrowRight' });
    expect(screen.getByText('패널 a')).toBeTruthy();
  });
  it('클릭으로 이동', () => {
    setup();
    fireEvent.click(screen.getByRole('tab', { name: 'C' }));
    expect(screen.getByText('패널 c')).toBeTruthy();
  });
});
