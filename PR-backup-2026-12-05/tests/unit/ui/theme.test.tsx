// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ThemeProvider, useTheme } from '@app/theme';

const initScript = readFileSync('apps/portfolio/theme-init.js', 'utf8');
const runInit = () => new Function(initScript)();
const html = document.documentElement;

afterEach(() => {
  localStorage.clear();
  html.removeAttribute('data-theme');
  html.removeAttribute('lang');
  html.classList.remove('theme-ready');
});

describe('theme-init.js', () => {
  it('저장된 테마·언어를 <html> 에 적용한다', () => {
    localStorage.setItem('dp:theme', 'light');
    localStorage.setItem('dp:lang', 'en');
    runInit();
    expect(html.dataset.theme).toBe('light');
    expect(html.lang).toBe('en');
  });
  it('저장값이 없거나 잘못되면 다크로 시작한다(사용자 결정: 기본 다크, 아무것도 저장하지 않음)', () => {
    localStorage.setItem('dp:theme', 'neon');
    runInit();
    expect(html.dataset.theme).toBe('dark');
    expect(html.lang).toBe('');
    localStorage.clear();
    html.removeAttribute('data-theme');
    runInit();
    expect(html.dataset.theme).toBe('dark');
    expect(localStorage.getItem('dp:theme')).toBeNull();
  });
});

function Probe() {
  const { theme, toggle } = useTheme();
  return (
    <>
      <p data-testid="theme">{theme}</p>
      <button onClick={toggle}>toggle</button>
    </>
  );
}

/** jsdom 에는 matchMedia 가 없으므로 OS 테마를 흉내 내는 가짜를 심는다. */
function mockOsTheme(initial: 'dark' | 'light') {
  let light = initial === 'light';
  const listeners = new Set<(e: { matches: boolean }) => void>();
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query.includes('light') ? light : !light;
    },
    media: query,
    addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: (e: { matches: boolean }) => void) => listeners.delete(fn),
  })) as unknown as typeof window.matchMedia;
  return {
    set(next: 'dark' | 'light') {
      light = next === 'light';
      act(() => listeners.forEach((fn) => fn({ matches: light })));
    },
    restore() {
      window.matchMedia = original;
    },
  };
}

describe('ThemeProvider 저장 정책', () => {
  it('저장값이 없으면 OS 테마와 무관하게 다크로 시작하고, 아무것도 저장하지 않는다', () => {
    const os = mockOsTheme('light');
    try {
      render(
        <ThemeProvider>
          <Probe />
        </ThemeProvider>,
      );
      expect(screen.getByTestId('theme').textContent).toBe('dark');
      expect(localStorage.getItem('dp:theme')).toBeNull();
      expect(html.dataset.theme).toBe('dark');
    } finally {
      os.restore();
    }
  });

  it('저장값이 없을 때 OS 테마가 바뀌어도 다크를 유지한다', () => {
    const os = mockOsTheme('dark');
    try {
      render(
        <ThemeProvider>
          <Probe />
        </ThemeProvider>,
      );
      os.set('light');
      expect(screen.getByTestId('theme').textContent).toBe('dark');
      expect(localStorage.getItem('dp:theme')).toBeNull();
    } finally {
      os.restore();
    }
  });

  it('사용자가 전환할 때만 저장하고, 이후에는 OS 변경을 따르지 않는다', () => {
    const os = mockOsTheme('dark');
    try {
      render(
        <ThemeProvider>
          <Probe />
        </ThemeProvider>,
      );
      fireEvent.click(screen.getByText('toggle'));
      expect(screen.getByTestId('theme').textContent).toBe('light');
      expect(localStorage.getItem('dp:theme')).toBe('light');
      expect(html.dataset.theme).toBe('light');
      os.set('light');
      os.set('dark');
      expect(screen.getByTestId('theme').textContent).toBe('light');
    } finally {
      os.restore();
    }
  });

  it('저장값이 있으면 OS 테마보다 우선한다', () => {
    const os = mockOsTheme('light');
    localStorage.setItem('dp:theme', 'dark');
    try {
      render(
        <ThemeProvider>
          <Probe />
        </ThemeProvider>,
      );
      expect(screen.getByTestId('theme').textContent).toBe('dark');
      expect(html.dataset.theme).toBe('dark');
    } finally {
      os.restore();
    }
  });
});

describe('ThemeProvider', () => {
  it('초기 스크립트가 정한 data-theme 를 초기값으로 쓰고, 마운트 뒤 전환 효과를 켠다', () => {
    html.dataset.theme = 'light';
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('theme').textContent).toBe('light');
    expect(html.classList.contains('theme-ready')).toBe(true);
  });
});
