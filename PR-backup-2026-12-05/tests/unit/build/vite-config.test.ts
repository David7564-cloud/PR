import { realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { normalizePath, type UserConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import config, { aliases } from '../../../vite.config';

// Windows 에서 cwd 드라이브 문자가 소문자(d:)면 config 경로와 별칭 경로의 대소문자가 갈려
// 같은 모듈이 두 번 번들되고 React context 가 쪼개진다. 모든 경로는 실제 경로(realpath)여야 한다.
const real = (p: string) => normalizePath(realpathSync.native(p));
const resolved = (config as (env: { mode: string; command: 'build' | 'serve' }) => UserConfig)({ mode: 'production', command: 'build' });

describe('vite.config 경로', () => {
  it.each(Object.entries(aliases))('별칭 %s 는 실제 경로', (_name, p) => {
    expect(p).toBe(real(p));
  });
  it('root 는 실제 경로', () => {
    expect(resolved.root).toBe(real(resolved.root!));
  });
  it('outDir 의 부모는 실제 경로', () => {
    const outDir = resolved.build!.outDir!;
    expect(dirname(outDir)).toBe(real(dirname(outDir)));
  });
});
