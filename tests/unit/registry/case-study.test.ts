import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findManifests, stripBom } from '@shared/registry/build';
import { parseManifest } from '@shared/registry/schema';
import { caseMetricErrors, caseSectionIds } from '@shared/registry/case-study';
import { CASE, COMPLETE, makeManifest } from './helpers';
import refs from './case-refs.json';

const L = (s: string) => ({ ko: s, en: s });
const withCase = (cs: Record<string, unknown>) => parseManifest(makeManifest({ ...COMPLETE, caseStudy: cs }));
const errorsOf = (r: ReturnType<typeof parseManifest>) => (r.ok ? [] : r.errors.join('\n'));

describe('caseStudy 스키마', () => {
  it('최소 조건을 채운 사례는 통과한다', () => {
    expect(withCase(CASE).ok).toBe(true);
  });
  it.each(['situation', 'task', 'actions', 'errors', 'learning', 'decisions'])('%s 가 비면 실패한다', (k) => {
    expect(withCase({ ...CASE, [k]: [] }).ok).toBe(false);
  });
  it('대안이 있는 결정이 하나도 없으면 실패한다', () => {
    const decisions = CASE.decisions.map((d) => ({ ...d, alternatives: [] }));
    expect(errorsOf(withCase({ ...CASE, decisions }))).toContain('대안이 있는 결정이 1개 이상');
  });
  it('대안은 장점이나 단점 중 하나가 있어야 한다', () => {
    const decisions = [{ ...CASE.decisions[0], alternatives: [{ option: L('Only option') }] }];
    expect(withCase({ ...CASE, decisions }).ok).toBe(false);
  });
  it('결과 문장에 숫자가 있는데 metricIds 가 비면 실패한다', () => {
    const result = { metricIds: [], notes: [{ text: { ko: '60분 줄었다', en: 'Saved time' }, source: 'original' }] };
    expect(errorsOf(withCase({ ...CASE, result }))).toContain('metricIds');
    expect(withCase({ ...CASE, result: { ...result, metricIds: ['M01'] } }).ok).toBe(true);
  });
  it('오류에 ref 를 두면 실패한다(ref 는 case-refs.json 에만)', () => {
    const errors = [{ ...CASE.errors[0], ref: 'abc1234' }];
    expect(withCase({ ...CASE, errors }).ok).toBe(false);
  });
});

describe('caseStudy 교차 검증과 섹션', () => {
  it('impact.json 에 없는 metricIds 를 찾아낸다', () => {
    const r = withCase({ ...CASE, result: { metricIds: ['M01', 'M99'], notes: [] } });
    if (!r.ok) throw new Error(r.errors.join('\n'));
    expect(caseMetricErrors([r.manifest], ['M01'])).toEqual([`${r.manifest.id}: 없는 지표 M99`]);
  });
  it('limits-next 는 한계와 future 가 모두 비면 빠진다', () => {
    const r = withCase(CASE);
    if (!r.ok) throw new Error(r.errors.join('\n'));
    expect(caseSectionIds(r.manifest)).toContain('limits-next');
    const bare = { ...r.manifest, status: undefined, story: undefined };
    expect(caseSectionIds(bare)).not.toContain('limits-next');
  });
});

// 저장소의 실제 manifest 와 case-refs.json
const manifests = findManifests(join(process.cwd(), 'projects'))
  .map((f) => parseManifest(JSON.parse(stripBom(readFileSync(f, 'utf8')))))
  .flatMap((r) => (r.ok ? [r.manifest] : []));
const allRefs = Object.values(refs as Record<string, string[][]>).flat(2);

describe('case-refs.json (공개 재구현 오류의 커밋 추적)', () => {
  it('사례가 있는 프로젝트는 3개이고, 공개 재구현 오류마다 ref 가 있다. 원본 업무 오류에는 없다', () => {
    const cases = manifests.filter((m) => m.caseStudy);
    expect(cases.map((m) => m.id).sort()).toEqual(['agent-office', 'partner-outreach', 'revenue-analytics']);
    for (const m of cases) {
      const list = (refs as Record<string, string[][]>)[m.id];
      expect(list, m.id).toHaveLength(m.caseStudy!.errors.length);
      m.caseStudy!.errors.forEach((e, i) => {
        if (e.source === 'rebuild') expect(list[i].length, `${m.id} errors[${i}]`).toBeGreaterThan(0);
        else expect(list[i], `${m.id} errors[${i}]`).toEqual([]);
        for (const r of list[i]) expect(r).toMatch(/^[0-9a-f]{7,12}$/);
      });
    }
  });

  const hasHistory = (() => {
    try {
      execFileSync('git', ['cat-file', '-e', 'cd7406e^{commit}'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  })();
  if (!hasHistory) console.info('[case-refs] 작업 저장소 이력(cd7406e)이 없어 커밋 존재 확인을 건너뜀(공개 squash 저장소)');
  it.skipIf(!hasHistory)('ref 는 작업 저장소에 실제로 있는 커밋이다', () => {
    for (const r of allRefs) expect(() => execFileSync('git', ['cat-file', '-e', `${r}^{commit}`], { stdio: 'ignore' }), r).not.toThrow();
  });

  it('manifest 와 생성된 레지스트리에 ref 가 없다', () => {
    const texts = findManifests(join(process.cwd(), 'projects')).map((f) => readFileSync(f, 'utf8'));
    const gen = join(process.cwd(), 'apps', 'portfolio', 'src', 'generated', 'registry.json');
    if (existsSync(gen)) texts.push(readFileSync(gen, 'utf8'));
    for (const r of allRefs) for (const t of texts) expect(t.includes(r), r).toBe(false);
  });

  const dist = join(process.cwd(), 'dist');
  it.skipIf(!existsSync(dist))('빌드 결과(dist)에 ref 가 없다', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
    const files = walk(dist).filter((f) => /\.(js|html|json|css)$/.test(f));
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      for (const r of allRefs) expect(text.includes(r), `${f}: ${r}`).toBe(false);
    }
  });
});

describe('사용자 확인 입력 반영(2026-12-06)', () => {
  it('사례 3개의 결정은 모두 대안이 하나 이상 있다', () => {
    for (const m of manifests.filter((x) => x.caseStudy)) {
      m.caseStudy!.decisions.forEach((d, i) => expect(d.alternatives?.length ?? 0, `${m.id} decisions[${i}]`).toBeGreaterThan(0));
    }
  });
  it('향후 개선은 사용자가 준 세 프로젝트와 기존 partner-landing 에만 있다', () => {
    const withFuture = manifests.filter((m) => (m.story?.future.length ?? 0) > 0).map((m) => m.id).sort();
    expect(withFuture).toEqual(['agent-office', 'candidate-grading-design', 'launch-calendar', 'partner-landing']);
  });
});
