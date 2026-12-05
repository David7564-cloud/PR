import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isReady } from '@shared/registry/aggregate';
import { manifestTemplate, scaffoldProject } from '@shared/registry/scaffold';
import { parseManifest, PLACEHOLDER, type Category } from '@shared/registry/schema';

const temps: string[] = [];
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'scaf-'));
  temps.push(d);
  return d;
};
afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop() as string, { recursive: true, force: true });
});

describe('scaffoldProject', () => {
  it('카테고리 폴더에 유효하지만 준비 안 된 manifest 를 만든다', () => {
    const cwd = tempDir();
    const dir = scaffoldProject({ cwd, id: 'new-demo', category: 'business-ops', type: 'live-demo' });
    expect(dir).toBe(join(cwd, 'projects', 'automation', 'new-demo'));
    const r = parseManifest(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.manifest.route).toBe('/demo/new-demo');
      expect(r.manifest.gate.registered).toBe(true);
      expect(isReady(r.manifest)).toBe(false);
    }
    expect(existsSync(join(dir, 'CHECKLIST.md'))).toBe(true);
  });
  it('새 템플릿은 개편 필드를 자리표시자로 채운다', () => {
    const m = manifestTemplate('new-demo', 'analytics', 'live-demo') as Record<string, { evidenceReference?: string }>;
    expect(parseManifest(m).ok).toBe(true);
    expect(m.status.evidenceReference).toBe(PLACEHOLDER.ko);
    const c = manifestTemplate('new-case', 'analytics', 'case-study') as Record<string, unknown>;
    expect(parseManifest(c).ok).toBe(true);
    expect(c.focusAreas).toBeDefined();
    expect(c.story).toBeDefined();
  });
  it('템플릿 결정은 대안을 미리 채우지 않고 향후 개선은 빈 배열이다(근거 있는 것만 적는 규칙)', () => {
    const m = manifestTemplate('new-demo', 'analytics', 'live-demo') as {
      story: { decisions: Array<Record<string, unknown>>; future: unknown[] };
    };
    expect(m.story.decisions[0]).not.toHaveProperty('alternatives');
    expect(m.story.future).toEqual([]);
  });
  it('사례는 case-studies 폴더, route 없음', () => {
    const cwd = tempDir();
    const dir = scaffoldProject({ cwd, id: 'old-case', category: 'monitoring', type: 'case-study' });
    expect(dir).toBe(join(cwd, 'projects', 'case-studies', 'old-case'));
    expect(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).route).toBeUndefined();
  });
  it('중복·잘못된 id 는 오류', () => {
    const cwd = tempDir();
    scaffoldProject({ cwd, id: 'dup', category: 'analytics', type: 'live-demo' });
    expect(() => scaffoldProject({ cwd, id: 'dup', category: 'analytics', type: 'live-demo' })).toThrow('이미 존재');
    expect(() => scaffoldProject({ cwd, id: 'Bad Id', category: 'analytics', type: 'live-demo' })).toThrow('id');
  });
  it('다른 카테고리·유형 폴더에 같은 id 가 있어도 오류', () => {
    const cwd = tempDir();
    scaffoldProject({ cwd, id: 'same', category: 'analytics', type: 'live-demo' });
    expect(() => scaffoldProject({ cwd, id: 'same', category: 'monitoring', type: 'live-demo' })).toThrow('이미 존재');
    expect(() => scaffoldProject({ cwd, id: 'same', category: 'monitoring', type: 'case-study' })).toThrow('이미 존재');
    expect(existsSync(join(cwd, 'projects', 'monitoring', 'same'))).toBe(false);
  });
  it('Windows 예약 이름은 거부', () => {
    const cwd = tempDir();
    for (const id of ['con', 'prn', 'aux', 'nul', 'com1', 'com9', 'lpt1', 'lpt9']) {
      expect(() => scaffoldProject({ cwd, id, category: 'analytics', type: 'live-demo' })).toThrow('예약');
    }
    expect(scaffoldProject({ cwd, id: 'console', category: 'analytics', type: 'live-demo' })).toBe(join(cwd, 'projects', 'analytics', 'console'));
  });
  it('알 수 없는 category·type 은 거부', () => {
    const cwd = tempDir();
    expect(() => scaffoldProject({ cwd, id: 'x', category: '../../evil' as Category, type: 'live-demo' })).toThrow('category');
    expect(() => scaffoldProject({ cwd, id: 'x', category: 'analytics', type: 'other' as 'live-demo' })).toThrow('type');
    expect(existsSync(join(cwd, 'projects'))).toBe(false);
  });
});
