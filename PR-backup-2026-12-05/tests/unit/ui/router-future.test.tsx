// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ROUTER_FUTURE } from '@app/router-future';

const FLAG_WARNING = 'React Router Future Flag Warning';

function renderRouter(future?: typeof ROUTER_FUTURE) {
  return render(
    <HashRouter future={future}>
      <Routes>
        <Route path="/" element={<p>본문</p>} />
      </Routes>
    </HashRouter>,
  );
}

const warnings = (spy: ReturnType<typeof vi.spyOn>) => spy.mock.calls.flat().map(String).join('\n');

describe('React Router v7 future flag', () => {
  // 경고는 메시지별로 한 번만 나오므로(react-router warnOnce) 플래그가 있는 경우를 먼저 검사한다.
  it('ROUTER_FUTURE 를 주면 future flag 경고가 없다', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderRouter(ROUTER_FUTURE);
    expect(screen.getByText('본문')).toBeTruthy();
    expect(warnings(warn)).not.toContain(FLAG_WARNING);
    warn.mockRestore();
  });
  it('플래그가 없으면 경고가 난다(위 검사가 실제 경고를 잡는지 확인)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderRouter();
    expect(warnings(warn)).toContain(FLAG_WARNING);
    warn.mockRestore();
  });
  it('App 은 ROUTER_FUTURE 로 HashRouter 를 만든다', () => {
    const src = readFileSync('apps/portfolio/src/App.tsx', 'utf8');
    expect(src).toContain('<HashRouter future={ROUTER_FUTURE}>');
  });
});
