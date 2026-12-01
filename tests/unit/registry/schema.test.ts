import { describe, expect, it } from 'vitest';
import { parseManifest } from '@shared/registry/schema';
import { makeManifest } from './helpers';

const errorsOf = (over: Record<string, unknown>) => {
  const r = parseManifest(makeManifest(over));
  return r.ok ? [] : r.errors;
};
const gate = makeManifest().gate as Record<string, boolean>;
const node = (id: string) => ({ id, label: { ko: id, en: id } });

describe('parseManifest', () => {
  it('유효한 manifest 와 기본값', () => {
    const r = parseManifest(makeManifest());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.manifest.featured).toBe(false);
      expect(r.manifest.order).toBe(100);
      expect(r.manifest.secondaryCategories).toEqual([]);
    }
  });
  it('id 형식', () => {
    expect(errorsOf({ id: 'Bad Id' }).join()).toContain('id');
  });
  it('automations 는 features id 여야 한다', () => {
    expect(errorsOf({ automations: ['nope'] }).join()).toContain('nope');
  });
  it('live-demo 는 /demo/<id> route 필수', () => {
    expect(errorsOf({ route: undefined }).join()).toContain('route');
    expect(errorsOf({ route: '/demo/other' }).join()).toContain('route');
  });
  it('case-study 는 route 를 가질 수 없다', () => {
    expect(errorsOf({ type: 'case-study' }).join()).toContain('route');
    expect(errorsOf({ type: 'case-study', route: undefined })).toEqual([]);
  });
  it('ko/en 둘 다 필요', () => {
    expect(errorsOf({ title: { ko: '제목' } }).join()).toContain('title.en');
  });
  it('공백뿐인 문구는 거부한다', () => {
    expect(errorsOf({ title: { ko: '   ', en: 'x' } }).join()).toContain('title.ko');
  });
  it('architecture 엣지는 존재하는 노드만', () => {
    const architecture = { nodes: [node('a')], edges: [['a', 'b']] };
    expect(errorsOf({ architecture }).join()).toContain('architecture');
  });
});

describe('알 수 없는 키 거부(strict)', () => {
  it('최상위 오타 키(automation)', () => {
    expect(errorsOf({ automation: ['f-live'] }).join()).toContain('automation');
  });
  it('중첩 객체의 추가 키', () => {
    expect(errorsOf({ gate: { ...gate, extra: true } }).join()).toContain('extra');
    expect(errorsOf({ title: { ko: 'a', en: 'b', jp: 'c' } }).join()).toContain('jp');
    expect(errorsOf({ features: [{ id: 'f-live', kind: 'live', label: { ko: 'a', en: 'b' }, note: 1 }] }).join()).toContain('note');
    const wf = makeManifest().workflow as Record<string, unknown>;
    expect(errorsOf({ workflow: { ...wf, extra: wf.input } }).join()).toContain('extra');
    expect(errorsOf({ architecture: { nodes: [{ ...node('a'), color: 'red' }], edges: [] } }).join()).toContain('color');
    expect(errorsOf({ architecture: { nodes: [node('a')], edges: [], layout: 'x' } }).join()).toContain('layout');
    const c = makeManifest().contribution as Record<string, unknown>;
    expect(errorsOf({ contribution: { ...c, others: [] } }).join()).toContain('others');
    expect(errorsOf({ tests: { unit: 1, e2e: 1, updated: '2026-11-29', flaky: 0 } }).join()).toContain('flaky');
  });
});

describe('중복 거부', () => {
  it('stack·secondaryCategories·capabilities·automations', () => {
    expect(errorsOf({ stack: ['React', 'React'] }).join()).toContain('stack');
    expect(errorsOf({ secondaryCategories: ['monitoring', 'monitoring'] }).join()).toContain('secondaryCategories');
    expect(errorsOf({ capabilities: ['security', 'security'] }).join()).toContain('capabilities');
    expect(errorsOf({ automations: ['f-live', 'f-live'] }).join()).toContain('automations');
  });
  it('architecture 노드 id·엣지 쌍', () => {
    expect(errorsOf({ architecture: { nodes: [node('a'), node('a')], edges: [] } }).join()).toContain('architecture');
    expect(errorsOf({ architecture: { nodes: [node('a'), node('b')], edges: [['a', 'b'], ['a', 'b']] } }).join()).toContain('architecture');
    expect(errorsOf({ architecture: { nodes: [node('a'), node('b')], edges: [['a', 'b'], ['b', 'a']] } })).toEqual([]);
  });
});

describe('tests.updated', () => {
  it('실제 날짜만 허용', () => {
    expect(errorsOf({ tests: { unit: 1, e2e: 0, updated: '2026-11-29' } })).toEqual([]);
    expect(errorsOf({ tests: { unit: 1, e2e: 0, updated: '2026-02-30' } }).join()).toContain('tests.updated');
    expect(errorsOf({ tests: { unit: 1, e2e: 0, updated: '2026-13-45' } }).join()).toContain('tests.updated');
  });
});

describe('기본값', () => {
  it('기본 배열은 manifest 끼리 공유되지 않는다', () => {
    const a = parseManifest(makeManifest());
    const b = parseManifest(makeManifest());
    expect(a.ok && b.ok && a.manifest.secondaryCategories !== b.manifest.secondaryCategories).toBe(true);
    expect(a.ok && b.ok && a.manifest.lessons !== b.manifest.lessons).toBe(true);
  });
});
