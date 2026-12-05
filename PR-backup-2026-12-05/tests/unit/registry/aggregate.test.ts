import { describe, expect, it } from 'vitest';
import { assertPublishable, computeStats, isReady, selectEntries } from '@shared/registry/aggregate';
import { categoriesIn, filterEntries } from '@shared/registry/filter';
import { parseManifest, type Manifest } from '@shared/registry/schema';
import { makeManifest } from './helpers';

const m = (over: Record<string, unknown>): Manifest => {
  const r = parseManifest(makeManifest(over));
  if (!r.ok) throw new Error(r.errors.join());
  return r.manifest;
};
const notReadyGate = { ...(makeManifest().gate as Record<string, boolean>), tested: false };

const items = [
  { manifest: m({ id: 'b-demo', route: '/demo/b-demo', order: 2, stack: ['React', 'Chart.js'] }), sourceDir: 'projects/x/b' },
  {
    manifest: m({ id: 'a-case', type: 'case-study', route: undefined, category: 'monitoring', secondaryCategories: ['ai-agents'], order: 1, automations: [], stack: ['Python', 'React'] }),
    sourceDir: 'projects/x/a',
  },
  { manifest: m({ id: 'c-wip', route: '/demo/c-wip', gate: notReadyGate }), sourceDir: 'projects/x/c' },
];

describe('isReady / selectEntries', () => {
  it('publishApproved 를 제외한 모든 게이트가 true 여야 ready', () => {
    expect(isReady(items[0].manifest)).toBe(true);
    expect(isReady(items[2].manifest)).toBe(false);
  });
  it('production 은 ready 만, development 는 전부(정렬: order, id)', () => {
    expect(selectEntries(items, 'production').map((e) => e.id)).toEqual(['a-case', 'b-demo']);
    const dev = selectEntries(items, 'development');
    expect(dev.map((e) => [e.id, e.ready])).toEqual([['a-case', true], ['b-demo', true], ['c-wip', false]]);
  });
  it('includePending 항목은 production 에서도 남고 ready=false 로 표시된다', () => {
    const withPending = items.map((it) => (it.manifest.id === 'c-wip' ? { ...it, includePending: true } : it));
    expect(selectEntries(withPending, 'production').map((e) => [e.id, e.ready])).toEqual([
      ['a-case', true],
      ['b-demo', true],
      ['c-wip', false],
    ]);
    expect(Object.keys(selectEntries(withPending, 'production')[2])).not.toContain('includePending');
  });
});

describe('computeStats', () => {
  it('수치를 manifest 에서 집계한다(구현 기능·자동화는 라이브 데모만)', () => {
    const s = computeStats(selectEntries(items, 'production'));
    expect(s).toMatchObject({ projects: 2, liveDemos: 1, caseStudies: 1, categories: 3, features: 2, liveFeatures: 1, simulatedFeatures: 1, automations: 1 });
    expect(s.stack[0]).toEqual({ name: 'React', count: 2 });
  });
  it('사례 카드의 기능·자동화는 구현 수치에 넣지 않는다', () => {
    const onlyCase = selectEntries(
      [{ manifest: m({ id: 'only-case', type: 'case-study', route: undefined, automations: ['f-live'] }), sourceDir: 'projects/x/o' }],
      'production',
    );
    expect(computeStats(onlyCase)).toMatchObject({ projects: 1, caseStudies: 1, features: 0, liveFeatures: 0, simulatedFeatures: 0, automations: 0 });
  });
});

describe('filterEntries', () => {
  const entries = selectEntries(items, 'production');
  it('카테고리(보조 포함)·검색어', () => {
    expect(filterEntries(entries, { category: 'ai-agents', query: '' }).map((e) => e.id)).toEqual(['a-case']);
    expect(filterEntries(entries, { category: 'all', query: 'chart.js' }).map((e) => e.id)).toEqual(['b-demo']);
    expect(filterEntries(entries, { category: 'all', query: 'zzz' })).toEqual([]);
  });
  it('categoriesIn 은 정의 순서를 따른다', () => {
    expect(categoriesIn(entries)).toEqual(['analytics', 'monitoring', 'ai-agents']);
  });
});

describe('filterEntries 검색 범위', () => {
  const t = (ko: string, en: string) => ({ ko, en });
  const entries = selectEntries(
    [
      {
        manifest: m({
          id: 'k-demo',
          route: '/demo/k-demo',
          title: t('매출 분석', 'Revenue'),
          secondaryCategories: ['web-apps'],
          features: [{ id: 'f-live', kind: 'live', label: t('일일 수집', 'Daily collect') }],
          problem: t('수작업 집계', 'Manual tally'),
          solution: t('자동 대조', 'Auto reconcile'),
        }),
        sourceDir: 'projects/x/k',
      },
      { manifest: m({ id: 'other', route: '/demo/other' }), sourceDir: 'projects/x/o' },
    ],
    'production',
  );
  const q = (query: string) => filterEntries(entries, { category: 'all', query }).map((e) => e.id);
  it('한글 제목·대소문자·앞뒤 공백', () => {
    expect(q('매출')).toEqual(['k-demo']);
    expect(q('  REVENUE ')).toEqual(['k-demo']);
  });
  it('NFD 로 입력해도 NFC 데이터와 일치', () => {
    expect(q('매출'.normalize('NFD'))).toEqual(['k-demo']);
  });
  it('보조 카테고리·기능 라벨(ko/en)·문제·해결', () => {
    expect(q('web-apps')).toEqual(['k-demo']);
    expect(q('일일 수집')).toEqual(['k-demo']);
    expect(q('daily collect')).toEqual(['k-demo']);
    expect(q('수작업')).toEqual(['k-demo']);
    expect(q('reconcile')).toEqual(['k-demo']);
  });
});

describe('assertPublishable (프로덕션 번들 안전장치)', () => {
  const pending = { mode: 'development' as const, entries: selectEntries(items, 'development'), stats: computeStats([]) };
  const clean = { mode: 'production' as const, entries: selectEntries(items, 'production'), stats: computeStats([]) };
  it('production 빌드에 준비 안 된 항목이 있으면 id 를 담아 던진다', () => {
    expect(() => assertPublishable(pending, { prod: true, mode: 'production' })).toThrow(/c-wip/);
  });
  it('준비된 항목만 있거나, 개발·e2e 모드면 통과', () => {
    expect(() => assertPublishable(clean, { prod: true, mode: 'production' })).not.toThrow();
    expect(() => assertPublishable(pending, { prod: true, mode: 'e2e' })).not.toThrow();
    expect(() => assertPublishable(pending, { prod: false, mode: 'development' })).not.toThrow();
  });
});
