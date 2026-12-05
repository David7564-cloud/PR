import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseThemeBlocks } from '@shared/design-system/contrast';

const css = readFileSync('shared/design-system/tokens.css', 'utf8');
const themes = parseThemeBlocks(css);
const PAIRS: [string, string][] = [
  ['--text', '--bg'], ['--text', '--panel'], ['--muted', '--bg'], ['--muted', '--panel'],
  ['--accent-text', '--bg'], ['--accent-text', '--panel'], ['--accent-ink', '--accent'],
  ['--ok', '--panel'], ['--warn', '--panel'], ['--danger', '--panel'],
];
/** 글자가 아닌 UI 경계(버튼·선택 칩 테두리): WCAG 1.4.11 비텍스트 대비 3:1 */
const NON_TEXT_PAIRS: [string, string][] = [['--accent-edge', '--bg'], ['--accent-edge', '--panel']];

describe('contrastRatio', () => {
  it('흑백 21:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
  });
});

describe.each(['dark', 'light'] as const)('%s 테마 WCAG AA', (theme) => {
  it.each(PAIRS)('%s on %s ≥ 4.5', (fg, bg) => {
    const t = themes[theme];
    expect(t[fg], `${fg} 없음`).toBeDefined();
    expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(NON_TEXT_PAIRS)('%s on %s ≥ 3 (비텍스트)', (fg, bg) => {
    const t = themes[theme];
    expect(t[fg], `${fg} 없음`).toBeDefined();
    expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(3);
  });
});

describe('저장된 테마가 없을 때(기본 다크, 사용자 결정)', () => {
  it('OS 색 설정(prefers-color-scheme)으로 토큰을 바꾸지 않고, :root 기본값이 다크 블록이다', () => {
    expect(css).not.toMatch(/prefers-color-scheme/);
    expect(css).toMatch(/:root,\s*\[data-theme='dark'\]\s*\{/);
  });
});
