// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { AppRoutes, guardKey } from '@app/routes';
import { ThemeProvider } from '@app/theme';

export const at = (path: string) =>
  render(
    <ThemeProvider>
      <I18nProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </I18nProvider>
    </ThemeProvider>,
  );

describe('라우트', () => {
  it('옛 #/demo 는 Live Demo 모음, 브레드크럼은 Projects', async () => {
    at('/demo');
    expect(await screen.findByRole('heading', { level: 1, name: 'Live Demo' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: '현재 위치' }).textContent).toContain('Projects');
  });
  it('#/projects/demos 는 상세가 아니라 데모 모음', async () => {
    at('/projects/demos');
    expect(await screen.findByRole('heading', { level: 1, name: 'Live Demo' })).toBeTruthy();
  });
  it.each([
    ['/ai-automation', 'automation'],
    ['/skills', 'skills'],
    ['/architecture', 'architecture'],
    ['/ai-technology', 'automation'],
    ['/ai-technology/nope', 'automation'],
  ])('%s → AI & Technology 의 %s 탭', async (path, tab) => {
    at(path);
    expect(await screen.findByRole('heading', { level: 1, name: 'AI & Technology' })).toBeTruthy();
    expect(screen.getByRole('tab', { selected: true }).id).toBe(`tab-${tab}`);
  });
  it('AI & Technology 탭을 방향키로 바꾸면 화면을 다시 만들지 않아 새 탭에 포커스가 남는다', async () => {
    at('/ai-technology/automation');
    const first = await screen.findByRole('tab', { selected: true });
    const heading = screen.getByRole('heading', { level: 1, name: 'AI & Technology' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    const next = await screen.findByRole('tab', { selected: true });
    expect(next.id).toBe('tab-skills');
    expect(document.activeElement).toBe(next);
    expect(screen.getByRole('heading', { level: 1, name: 'AI & Technology' })).toBe(heading);
  });
  it('다른 화면으로 옮기면 오류 경계가 새로 만들어진다(탭 묶음만 같은 키)', () => {
    expect(guardKey('/ai-technology/skills', '/ai-technology')).toBe('/ai-technology');
    expect(guardKey('/projects/a', undefined)).toBe('/projects/a');
  });
});
