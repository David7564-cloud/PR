import { describe, expect, it } from 'vitest';
import { parseManifest } from '@shared/registry/schema';
import { COMPLETE, STATUS, STORY, makeManifest } from './helpers';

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

describe('개편 필드', () => {
  const asCase = (over: Record<string, unknown>) => {
    const m = makeManifest({ type: 'case-study', ...over });
    delete m.route;
    const r = parseManifest(m);
    return r.ok ? [] : r.errors;
  };
  it('focusAreas·status·story 를 받는다', () => {
    expect(errorsOf(COMPLETE)).toEqual([]);
  });
  it('없는 focusArea 는 거부', () => {
    expect(errorsOf({ focusAreas: ['sales'] }).join()).toContain('focusAreas');
  });
  it('focusAreas 중복은 거부', () => {
    expect(errorsOf({ focusAreas: ['automation', 'automation'] }).join()).toContain('focusAreas 중복');
  });
  it('예약 id demos 는 거부', () => {
    expect(errorsOf({ id: 'demos', route: '/demo/demos' }).join()).toContain('예약');
  });
  it('live-demo 의 status 는 live-demo·synthetic-static', () => {
    expect(errorsOf({ ...COMPLETE, status: { ...STATUS, implementationStatus: 'design-only' } }).join()).toContain('status');
    expect(errorsOf({ ...COMPLETE, status: { ...STATUS, demoMode: 'none' } }).join()).toContain('status');
  });
  it('case-study 의 status 는 design-only·none', () => {
    expect(asCase({ status: { ...STATUS, evidenceType: 'design-doc' } }).join()).toContain('case-study');
    expect(asCase({ status: { ...STATUS, implementationStatus: 'design-only', demoMode: 'none', evidenceType: 'design-doc' }, story: STORY })).toEqual([]);
  });
  it('decision 의 alternatives 는 생략할 수 있다', () => {
    const decisions = [{ decision: STORY.decisions[0].decision, why: STORY.decisions[0].why }];
    const r = parseManifest(makeManifest({ ...COMPLETE, story: { ...STORY, decisions } }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.manifest.story?.decisions[0].alternatives).toBeUndefined();
  });
  it('future 가 없으면 빈 배열이 된다', () => {
    const { future: _omit, ...rest } = STORY;
    const r = parseManifest(makeManifest({ ...COMPLETE, story: rest }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.manifest.story?.future).toEqual([]);
  });
  it('future 는 빈 배열도 받는다', () => {
    expect(errorsOf({ ...COMPLETE, story: { ...STORY, future: [] } })).toEqual([]);
  });
  it('evidenceType automated-tests 는 tests 기록 필요', () => {
    expect(errorsOf({ status: STATUS }).join()).toContain('tests');
  });
  it('contribution 은 8키만', () => {
    const msg = errorsOf({ contribution: { me: [] } }).join();
    expect(msg).toContain('contribution');
    expect(msg).toContain('me');
  });
  it('contribution 에 일부 키만 있어도 8키가 모두 채워진다', () => {
    const r = parseManifest(makeManifest({ contribution: { problem: [{ ko: '문제', en: 'Problem' }] } }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Object.keys(r.manifest.contribution).sort()).toEqual(
        ['aiAssisted', 'design', 'problem', 'rebuild', 'requirements', 'rules', 'unverified', 'verification'],
      );
      expect(r.manifest.contribution.problem).toHaveLength(1);
      expect(r.manifest.contribution.rules).toEqual([]);
    }
  });
});
