import { describe, expect, it } from 'vitest';
import { selectEntries } from '@shared/registry/aggregate';
import { filterEntries, focusAreasIn, stacksIn, typesIn } from '@shared/registry/filter';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { parseManifest, type Manifest } from '@shared/registry/schema';
import { makeManifest } from './helpers';

const m = (over: Record<string, unknown>): Manifest => {
  const r = parseManifest(makeManifest(over));
  if (!r.ok) throw new Error(r.errors.join());
  return r.manifest;
};
// order 로 목록 순서를 고정한다(같은 order 면 id 순이라 case-b 가 먼저 온다).
const entries = selectEntries(
  [
    { manifest: m({ id: 'demo-a', route: '/demo/demo-a', order: 1, stack: ['React', 'Chart.js'] }), sourceDir: 'p/a' },
    { manifest: m({ id: 'case-b', type: 'case-study', route: undefined, order: 2, automations: [], stack: ['Python'] }), sourceDir: 'p/b' },
  ],
  'production',
);
const ids = (f: Parameters<typeof filterEntries>[1]) => filterEntries(entries, f).map((e) => e.id);

describe('상태(유형)·기술 필터', () => {
  it('유형으로 거른다(all·미지정은 전체)', () => {
    expect(ids({ category: 'all', query: '', type: 'case-study' })).toEqual(['case-b']);
    expect(ids({ category: 'all', query: '', type: 'live-demo' })).toEqual(['demo-a']);
    expect(ids({ category: 'all', query: '', type: 'all' })).toEqual(['demo-a', 'case-b']);
    expect(ids({ category: 'all', query: '' })).toEqual(['demo-a', 'case-b']);
  });
  it('기술로 거른다(빈 문자열·미지정은 전체, 정확히 같은 이름만)', () => {
    expect(ids({ category: 'all', query: '', stack: 'Python' })).toEqual(['case-b']);
    expect(ids({ category: 'all', query: '', stack: 'chart.js' })).toEqual([]);
    expect(ids({ category: 'all', query: '', stack: '' })).toEqual(['demo-a', 'case-b']);
  });
  it('카테고리·검색어와 함께 쓴다', () => {
    expect(ids({ category: 'all', query: 'chart', type: 'live-demo', stack: 'React' })).toEqual(['demo-a']);
    expect(ids({ category: 'all', query: 'chart', type: 'case-study' })).toEqual([]);
  });
  it('목록에 있는 유형(정의 순서)과 기술(이름순)만 고를 수 있다', () => {
    expect(typesIn(entries)).toEqual(['live-demo', 'case-study']);
    expect(typesIn(entries.filter((e) => e.type === 'live-demo'))).toEqual(['live-demo']);
    // 두 항목 모두 stack 을 덮어써서 헬퍼 기본값(TypeScript)은 없다.
    expect(stacksIn(entries)).toEqual(['Chart.js', 'Python', 'React']);
  });
});

const fe = (id: string, focusAreas?: string[]) =>
  ({ ...makeManifest({ id, route: `/demo/${id}` }), focusAreas, ready: true, sourceDir: `projects/x/${id}`, secondaryCategories: [], featured: false, order: 1, lessons: [] }) as unknown as RegistryEntry;

describe('focus 필터', () => {
  const list = [fe('a', ['automation', 'business']), fe('b', ['data-analytics']), fe('c')];
  it('all·미지정이면 전체', () => {
    expect(filterEntries(list, { category: 'all', query: '', focus: 'all' }).map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });
  it('focus 로 거르고 focusAreas 없는 항목은 빠진다', () => {
    expect(filterEntries(list, { category: 'all', query: '', focus: 'business' }).map((e) => e.id)).toEqual(['a']);
  });
  it('focusAreasIn 은 정의 순서로 쓰인 값만', () => {
    expect(focusAreasIn(list)).toEqual(['business', 'automation', 'data-analytics']);
  });
});
