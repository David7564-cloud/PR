// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';

let calls = 0;
vi.mock('@app/demos', () => ({
  demoLoaders: {
    'demo-x': () => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('chunk load failed')) : Promise.resolve({ default: () => <p>데모 본문</p> });
    },
  },
}));
vi.mock('@app/registry', () => {
  const entry = { id: 'demo-x', type: 'live-demo', title: { ko: '데모 X', en: 'Demo X' }, summary: { ko: '요약', en: 'Summary' } };
  return { registry: { entries: [entry], stats: {} }, findEntry: (id: string) => (id === 'demo-x' ? entry : undefined) };
});

const { DemoHost } = await import('@app/pages/DemoHost');
const { Layout } = await import('@app/layout/Layout');
const { ThemeProvider } = await import('@app/theme');

describe('DemoHost', () => {
  it('지연 로딩 실패 후 다시 시도하면 모듈을 새로 불러온다', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <I18nProvider>
        <MemoryRouter initialEntries={['/demo/demo-x']}>
          <Routes>
            <Route path="/demo/:id" element={<DemoHost />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('데모 본문')).toBeTruthy();
    expect(calls).toBe(2);
    spy.mockRestore();
  });
  it('문서 제목은 데모 제목, 없는 데모는 페이지 없음 제목', async () => {
    const at = (path: string) =>
      render(
        <I18nProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/demo/:id" element={<DemoHost />} />
            </Routes>
          </MemoryRouter>
        </I18nProvider>,
      );
    const found = at('/demo/demo-x');
    expect(document.title).toBe('데모 X · David AI Portfolio');
    await screen.findByText('데모 본문');
    found.unmount();
    document.title = '';
    at('/demo/no-such');
    expect(document.title).toBe('페이지를 찾을 수 없습니다 · David AI Portfolio');
  });
});

describe('Layout', () => {
  const renderLayout = () =>
    render(
      <ThemeProvider>
        <I18nProvider>
          <MemoryRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<h1>홈</h1>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </I18nProvider>
      </ThemeProvider>,
    );

  it('모바일 메뉴는 Escape 로 닫힌다', () => {
    renderLayout();
    const menu = screen.getByRole('button', { name: '메뉴' });
    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
  });
  it('주 메뉴에 옛 메뉴(Skills·Live Demo)가 없다', () => {
    renderLayout();
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    expect(nav.textContent).toContain('Projects');
    expect(nav.textContent).not.toContain('Skills');
    expect(nav.textContent).not.toContain('Live Demo');
    expect(nav.textContent).not.toContain('Case Studies');
    expect(nav.querySelectorAll('a')).toHaveLength(6);
  });
  it('테마 버튼은 라이트 테마 여부를 aria-pressed 로 알린다', () => {
    renderLayout();
    const btn = screen.getByTestId('theme-toggle');
    const before = btn.getAttribute('aria-pressed');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe(before === 'true' ? 'false' : 'true');
    expect(btn.getAttribute('aria-pressed')).toBe(String(document.documentElement.dataset.theme === 'light'));
  });
  it('언어 버튼의 접근 이름은 보이는 글자를 포함한다', () => {
    renderLayout();
    const btn = screen.getByRole('button', { name: /EN/ });
    expect(btn.getAttribute('aria-label')).toContain(btn.textContent ?? '');
  });
});
