import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildRegistry } from '@shared/registry/build';
import { renderDocs } from '../../../scripts/lib/docs';

describe('생성 문서', () => {
  it('디스크의 문서가 지금 manifest 로 다시 만든 문서와 같다(다르면 npm run docs)', () => {
    const cwd = process.cwd();
    const { file, errors } = buildRegistry({ roots: [join(cwd, 'projects')], mode: 'production', cwd });
    expect(errors).toEqual([]);
    const docs = renderDocs(file, JSON.parse(readFileSync('package.json', 'utf8')));
    const stale = [...docs].filter(([path, content]) => !existsSync(path) || readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== content).map(([p]) => p);
    // 생성 폴더(기능 명세·career)에 생성기가 만들지 않는 문서가 남아 있으면 안 된다.
    const extra = ['docs/specs', 'docs/career']
      .flatMap((dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => `${dir}/${f}`) : []))
      .filter((p) => !docs.has(p));
    expect({ stale, extra }).toEqual({ stale: [], extra: [] });
  });
});
