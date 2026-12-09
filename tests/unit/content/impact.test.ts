import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findManifests, stripBom } from '@shared/registry/build';
import { impactRefErrors, impactWarnings, parseImpact } from '@shared/content/impact-schema';
import { cards, combined, evidenceTally, formatCardValue, outcomes } from '@shared/content/impact';

const raw = JSON.parse(stripBom(readFileSync(join(process.cwd(), 'shared/content/impact.json'), 'utf8')));
const projectIds = findManifests(join(process.cwd(), 'projects')).map((f) => (JSON.parse(stripBom(readFileSync(f, 'utf8'))) as { id: string }).id);
const L = (s: string) => ({ ko: s, en: s });
const metric = (over: Record<string, unknown> = {}) => ({
  id: 'M90', projectId: 'agent-office', name: L('일 소요 시간'), value: 5, unit: 'count', detail: null,
  evidence: 'MEASURED', reporter: 'self', period: null, method: L('본인 기록'), sample: null, assumptions: null, source: null, verifiedAt: null,
  ...over,
});
const file = (metrics: unknown[], extra: Record<string, unknown> = {}) => ({
  version: '1.0.0', updated: '2026-12-05', metrics, cards: [], combineGroups: [], benefits: [], ...extra,
});
const errorsOf = (json: unknown) => {
  const r = parseImpact(json);
  return r.ok ? impactRefErrors(r.impact, projectIds) : r.errors;
};

describe('impact.json (실제 파일)', () => {
  it('스키마와 교차 검증을 통과한다', () => {
    const r = parseImpact(raw);
    expect(r.ok ? [] : r.errors).toEqual([]);
    if (r.ok) expect(impactRefErrors(r.impact, projectIds)).toEqual([]);
  });
  it('MEASURED 지표는 모두 측정 방법이 있어 경고가 없다(2026-12-06 사용자 확인 입력)', () => {
    const r = parseImpact(raw);
    if (!r.ok) throw new Error('parse');
    expect(impactWarnings(r.impact)).toEqual([]);
  });
  it('측정 방법이 없는 MEASURED 지표는 경고한다', () => {
    const r = parseImpact(file([metric({ method: null })]));
    if (!r.ok) throw new Error('parse');
    expect(impactWarnings(r.impact)).toHaveLength(1);
  });
  it('운영 효과는 프로젝트 4개에 하나씩 있다', () => {
    const r = parseImpact(raw);
    if (!r.ok) throw new Error('parse');
    expect(r.impact.benefits.map((b) => b.projectId)).toEqual(['revenue-analytics', 'launch-calendar', 'market-watch', 'partner-outreach']);
  });
  it('카드 값은 V6 공개 수치와 같다', () => {
    const v = Object.fromEntries(cards.map((c) => [c.id, formatCardValue(c)]));
    expect(v).toEqual({ 'revenue-analytics': '95%', 'launch-calendar': '96.7%', 'market-watch': '100%', adoption: '8 / 20', 'partner-outreach': '60+' });
  });
  it('V6 호환 outcomes: 전후 값은 둘 다 있을 때만', () => {
    expect(outcomes.find((o) => o.id === 'revenue-analytics')).toMatchObject({ before: 60, after: 3 });
    expect(outcomes.find((o) => o.id === 'launch-calendar')).toMatchObject({ before: 60, after: 2 });
    expect(outcomes.find((o) => o.id === 'partner-outreach')?.before).toBeUndefined();
  });
  it('합산 문장은 combine 그룹에서 계산한다', () => {
    expect(combined.ko).toBe('매출 분석과 출시 일정 관리 합산: 일평균 120분 → 5분, 115분 절감 (95.8%). 다른 업무는 합산하지 않았습니다.');
    expect(combined.en).toBe('Revenue analysis and release scheduling combined: 120 → 5 min/day, saving 115 min (95.8%). Other tasks are excluded.');
  });
  it('근거 분류 집계는 5종 모두를 0 포함으로 돌려준다', () => {
    const t = evidenceTally(6);
    expect(Object.keys(t).sort()).toEqual(['BENCHMARK', 'MEASURED', 'NOT_MEASURED', 'SIMULATION', 'TARGET']);
    expect(t.SIMULATION).toBe(6);
    expect(t.BENCHMARK).toBe(0);
  });
});

describe('impact 스키마 규칙', () => {
  it('value 와 before/after 를 같이 쓰면 거부', () => {
    expect(errorsOf(file([metric({ before: 10, after: 5 })])).join()).toMatch(/한 모양/);
  });
  it('결과 값이 null 이면 NOT_MEASURED 여야 한다(그 반대도)', () => {
    expect(errorsOf(file([metric({ value: null })])).join()).toMatch(/NOT_MEASURED/);
    expect(errorsOf(file([metric({ evidence: 'NOT_MEASURED' })])).join()).toMatch(/NOT_MEASURED/);
  });
  it('지표 이름에 테스트 관련 단어 금지', () => {
    expect(errorsOf(file([metric({ name: { ko: '테스트 통과 수', en: 'Tests passed' } })])).join()).toMatch(/테스트/);
  });
  it('MEASURED 는 reporter=self, SIMULATION 은 reporter=demo', () => {
    expect(errorsOf(file([metric({ reporter: 'demo' })])).join()).toMatch(/reporter/);
    expect(errorsOf(file([metric({ evidence: 'SIMULATION' })])).join()).toMatch(/reporter/);
  });
  it('없는 프로젝트·없는 지표 참조는 거부', () => {
    expect(errorsOf(file([metric({ projectId: 'no-such' })])).join()).toMatch(/no-such/);
    expect(errorsOf(file([metric()], { cards: [{ id: 'x', metricIds: ['M99'], title: L('t'), detail: L('d') }] })).join()).toMatch(/M99/);
  });
  it('combine 그룹은 단위가 같고 전후 값이 있는 지표 2개 이상', () => {
    const a = metric({ id: 'M91', value: undefined, before: 10, after: 5, unit: 'min/day', combine: 'g' });
    const b = metric({ id: 'M92', value: undefined, before: 10, after: 5, unit: 'count', combine: 'g' });
    delete (a as Record<string, unknown>).value;
    delete (b as Record<string, unknown>).value;
    expect(errorsOf(file([a, b], { combineGroups: [{ id: 'g', label: L('g') }] })).join()).toMatch(/단위/);
  });
});
