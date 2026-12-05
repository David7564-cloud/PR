import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('README 이미지', () => {
  it('README 가 가리키는 스크린샷은 모두 있다', () => {
    const links = [...readFileSync('README.md', 'utf8').matchAll(/\]\((screenshots\/[^)]+\.png)\)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((l) => !existsSync(l))).toEqual([]);
  });
});
