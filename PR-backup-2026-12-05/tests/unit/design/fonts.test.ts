import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 사용자 결정(2026-12-01): 원본 Paperlogy TTF 를 수정 없이 번들한다.
const FONTS = 'shared/design-system/fonts';
const WEIGHTS = ['Paperlogy-4Regular', 'Paperlogy-6SemiBold', 'Paperlogy-8ExtraBold'];

describe('번들 폰트(원본 그대로)', () => {
  it('라이선스 파일이 함께 있고 폰트의 저작권 표시와 OFL 1.1 전문을 담는다', () => {
    const text = readFileSync(`${FONTS}/LICENSE.txt`, 'utf8');
    expect(text).toContain('Copyright © 2024 PT&');
    expect(text).toContain('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007');
    expect(text).toContain('TERMINATION');
  });
  it('tokens.css 가 가리키는 TTF 가 모두 있다', () => {
    const css = readFileSync('shared/design-system/tokens.css', 'utf8');
    for (const w of WEIGHTS) {
      expect(css).toContain(`url('./fonts/${w}.ttf')`);
      expect(existsSync(`${FONTS}/${w}.ttf`), w).toBe(true);
    }
  });
});
