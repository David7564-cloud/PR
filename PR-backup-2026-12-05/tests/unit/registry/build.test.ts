import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildRegistry, findManifests } from '@shared/registry/build';

const cwd = process.cwd();
const fixtures = join(cwd, 'tests', 'fixtures', 'projects');
const alpha = readFileSync(join(fixtures, 'fixture-alpha', 'manifest.json'), 'utf8');

const temps: string[] = [];
const tempDir = (prefix: string) => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  temps.push(d);
  return d;
};
afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop() as string, { recursive: true, force: true });
});

const put = (root: string, rel: string, content: string) => {
  const parts = rel.split('/');
  mkdirSync(join(root, ...parts.slice(0, -1)), { recursive: true });
  writeFileSync(join(root, ...parts), content);
};
/** 디렉터리 링크(Windows 는 junction). 권한 등으로 만들 수 없으면 false. */
const tryLink = (target: string, path: string): boolean => {
  try {
    symlinkSync(target, path, 'junction');
    return true;
  } catch {
    return false;
  }
};

describe('buildRegistry', () => {
  it('production 은 게이트 미완 항목을 제외한다', () => {
    const { file, errors } = buildRegistry({ roots: [fixtures], mode: 'production', cwd });
    expect(errors).toEqual([]);
    expect(file.entries.map((e) => e.id)).toEqual(['fixture-alpha', 'fixture-beta']);
    expect(file.entries[0].sourceDir).toBe('tests/fixtures/projects/fixture-alpha');
    expect(file.stats).toMatchObject({ projects: 2, liveDemos: 1, caseStudies: 1, categories: 2, automations: 1 });
  });
  it('includePendingRoots 의 게이트 미완 항목은 production 에도 포함된다(E2E 전용)', () => {
    const { file, errors } = buildRegistry({ roots: [fixtures], mode: 'production', cwd, includePendingRoots: [fixtures] });
    expect(errors).toEqual([]);
    expect(file.entries.map((e) => [e.id, e.ready])).toEqual([
      ['fixture-alpha', true],
      ['fixture-beta', true],
      ['fixture-gamma', false],
    ]);
    expect(file.stats.projects).toBe(3);
  });
  it('development 는 전부 포함', () => {
    expect(buildRegistry({ roots: [fixtures], mode: 'development', cwd }).file.entries).toHaveLength(3);
  });
  it('없는 루트는 빈 결과', () => {
    expect(buildRegistry({ roots: [join(cwd, 'no-such-dir')], mode: 'production', cwd }).file.entries).toEqual([]);
  });
  it('JSON 오류·스키마 오류·id 중복을 보고한다', () => {
    const root = tempDir('reg-');
    put(root, 'bad-json/manifest.json', '{');
    put(root, 'bad-schema/manifest.json', '{"id":"x"}');
    put(root, 'dup1/manifest.json', alpha);
    put(root, 'dup2/manifest.json', alpha);
    const { errors } = buildRegistry({ roots: [root], mode: 'production', cwd: root });
    const parseError = errors.find((e) => e.includes('JSON 파싱 실패'));
    expect(parseError).toMatch(/^bad-json\/manifest\.json: JSON 파싱 실패 \(.+\)$/);
    expect(errors.some((e) => e.startsWith('bad-schema/manifest.json:'))).toBe(true);
    const dup = errors.find((e) => e.includes('id 중복'));
    expect(dup).toContain('dup1/manifest.json');
    expect(dup).toContain('dup2/manifest.json');
  });
  it('UTF-8 BOM 이 붙은 manifest 도 읽는다', () => {
    const root = tempDir('reg-');
    put(root, 'bom/manifest.json', `${String.fromCharCode(0xfeff)}${alpha}`);
    const { file, errors } = buildRegistry({ roots: [root], mode: 'production', cwd: root });
    expect(errors).toEqual([]);
    expect(file.entries.map((e) => e.id)).toEqual(['fixture-alpha']);
  });
  it('manifest 가 있는 폴더의 하위(public/manifest.json 등)는 내려가지 않는다', () => {
    const root = tempDir('reg-');
    put(root, 'g/web/manifest.json', alpha);
    put(root, 'g/web/public/manifest.json', JSON.stringify({ name: 'PWA', icons: [] }));
    expect(findManifests(root).map((f) => f.slice(root.length + 1).split(/[\\/]/).join('/'))).toEqual(['g/web/manifest.json']);
    expect(buildRegistry({ roots: [root], mode: 'production', cwd: root }).errors).toEqual([]);
  });
  it('cwd 밖 경로는 오류(절대 경로가 번들에 들어가지 않게)', () => {
    const other = tempDir('reg-cwd-');
    const { file, errors } = buildRegistry({ roots: [fixtures], mode: 'production', cwd: other });
    expect(file.entries).toEqual([]);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.every((e) => e.includes('cwd 밖'))).toBe(true);
  });
  it('production 에서 공개 대상(ready)에 스캐폴드 자리표시자가 남으면 오류', () => {
    const root = tempDir('reg-');
    const draft = JSON.parse(alpha) as Record<string, unknown>;
    draft.problem = { ko: '(작성 필요)', en: 'Real text' };
    put(root, 'draft/manifest.json', JSON.stringify(draft));
    const prod = buildRegistry({ roots: [root], mode: 'production', cwd: root });
    expect(prod.errors.some((e) => e.startsWith('draft/manifest.json:') && e.includes('자리표시자'))).toBe(true);
    expect(prod.file.entries).toEqual([]);
    expect(buildRegistry({ roots: [root], mode: 'development', cwd: root }).errors).toEqual([]);
  });
  it('공개 대상(ready)에 focusAreas·status·story 가 없으면 오류', () => {
    const root = tempDir('reg-');
    const bare = JSON.parse(alpha) as Record<string, unknown>;
    delete bare.focusAreas;
    delete bare.status;
    delete bare.story;
    put(root, 'bare/manifest.json', JSON.stringify(bare));
    for (const mode of ['production', 'development'] as const) {
      const { file, errors } = buildRegistry({ roots: [root], mode, cwd: root });
      expect(errors.join()).toContain('focusAreas·status·story');
      expect(errors.join()).toContain('bare/manifest.json');
      expect(file.entries).toEqual([]);
    }
  });
  it('공개 대상(ready)은 빠진 필드만 알린다', () => {
    const root = tempDir('reg-');
    const partial = JSON.parse(alpha) as Record<string, unknown>;
    delete partial.story;
    put(root, 'partial/manifest.json', JSON.stringify(partial));
    const { errors } = buildRegistry({ roots: [root], mode: 'production', cwd: root });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('없음: story');
  });
  it('게이트 미완 항목은 새 필드가 없어도 통과', () => {
    const root = tempDir('reg-');
    const wip = JSON.parse(alpha) as Record<string, unknown>;
    delete wip.focusAreas;
    delete wip.status;
    delete wip.story;
    wip.gate = { ...(wip.gate as Record<string, boolean>), tested: false };
    put(root, 'wip/manifest.json', JSON.stringify(wip));
    const dev = buildRegistry({ roots: [root], mode: 'development', cwd: root });
    expect(dev.errors).toEqual([]);
    expect(dev.file.entries.map((e) => e.id)).toEqual(['fixture-alpha']);
    expect(buildRegistry({ roots: [root], mode: 'production', cwd: root }).errors).toEqual([]);
  });
  it('fixture 는 개편 필드를 모두 갖춘다(gamma 제외)', () => {
    for (const id of ['fixture-alpha', 'fixture-beta']) {
      const m = JSON.parse(readFileSync(join(fixtures, id, 'manifest.json'), 'utf8')) as Record<string, unknown>;
      expect([m.focusAreas, m.status, m.story].every((v) => v !== undefined), id).toBe(true);
    }
  });
  it('준비 안 된(not ready) 자리표시자 manifest 는 production 에서 조용히 제외', () => {
    const root = tempDir('reg-');
    const wip = JSON.parse(alpha) as Record<string, unknown>;
    wip.summary = { ko: '(작성 필요)', en: '(to be written)' };
    wip.gate = { ...(wip.gate as Record<string, boolean>), tested: false };
    put(root, 'wip/manifest.json', JSON.stringify(wip));
    const prod = buildRegistry({ roots: [root], mode: 'production', cwd: root });
    expect(prod.errors).toEqual([]);
    expect(prod.file.entries).toEqual([]);
  });
});

describe('링크(symlink/junction) 거부', () => {
  it('자기 자신을 가리키는 junction 루프도 예외 없이 오류로 보고', (ctx) => {
    const root = tempDir('reg-loop-');
    put(root, 'a/b/manifest.json', alpha);
    if (!tryLink(root, join(root, 'a', 'loop'))) ctx.skip();
    const { file, errors } = buildRegistry({ roots: [root], mode: 'production', cwd: root });
    expect(errors).toEqual(['a/loop: 심볼릭 링크는 허용되지 않음']);
    expect(file.entries.map((e) => e.id)).toEqual(['fixture-alpha']);
  });
  it('외부 폴더로 가는 링크의 manifest 는 포함하지 않는다', (ctx) => {
    const outside = tempDir('reg-out-');
    put(outside, 'ext/manifest.json', alpha.replace(/fixture-alpha/g, 'ext-x'));
    const root = tempDir('reg-link-');
    if (!tryLink(outside, join(root, 'link'))) ctx.skip();
    const { file, errors } = buildRegistry({ roots: [root], mode: 'production', cwd: root });
    expect(file.entries).toEqual([]);
    expect(errors).toEqual(['link: 심볼릭 링크는 허용되지 않음']);
  });
});
