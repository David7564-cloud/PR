import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSkills, skillsRefErrors, skillsWarnings } from '@shared/content/skills-schema';
import { LEVEL_ORDER, skills, skillsByLevel, unconfirmedSkills } from '@shared/content/skills';

const raw = JSON.parse(readFileSync('shared/content/skills.json', 'utf8'));
const L = (s: string) => ({ ko: s, en: s });
const base = {
  id: 'x-skill', name: L('X'), purpose: L('p'), projects: [], scope: L('s'), evidence: L('e'),
  evidenceKind: 'public-repo', limits: L('l'), level: 'hands-on', confirmed: true,
};
const file = (s: Record<string, unknown>[]) => ({ version: 1, updated: '2026-12-05', skills: s });

describe('skills.json', () => {
  it('저장소의 초안 12개가 스키마를 통과한다', () => {
    const r = parseSkills(raw);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.file.skills).toHaveLength(12);
  });
  it('알 수 없는 필드(점수·퍼센트)를 거부한다', () => {
    expect(parseSkills(file([{ ...base, score: 80 }])).ok).toBe(false);
  });
  it('hands-on 은 공개 저장소 근거, practical 은 본인 제공 근거가 필요하다', () => {
    expect(parseSkills(file([{ ...base, level: 'hands-on', evidenceKind: 'self-reported' }])).ok).toBe(false);
    expect(parseSkills(file([{ ...base, level: 'practical', evidenceKind: 'public-repo' }])).ok).toBe(false);
    expect(parseSkills(file([{ ...base, level: 'practical', evidenceKind: 'both' }])).ok).toBe(true);
    expect(parseSkills(file([{ ...base, level: 'familiar', evidenceKind: 'self-reported' }])).ok).toBe(true);
  });
  it('id 중복을 거부한다', () => {
    expect(parseSkills(file([base, base])).ok).toBe(false);
  });
  it('없는 프로젝트 id 를 찾아낸다', () => {
    const r = parseSkills(file([{ ...base, projects: ['agent-office', 'nope'] }]));
    if (!r.ok) throw new Error(r.errors.join('\n'));
    expect(skillsRefErrors(r.file, ['agent-office'])).toEqual(['x-skill: 없는 프로젝트 nope']);
  });
  it('미확인 항목은 경고만 낸다', () => {
    const r = parseSkills(file([{ ...base, confirmed: false }]));
    if (!r.ok) throw new Error(r.errors.join('\n'));
    expect(skillsWarnings(r.file)).toEqual(['x-skill: 사용자 확인 전(confirmed=false)']);
  });
  it('런타임 셀렉터: 레벨 순서대로 묶고 빈 레벨은 뺀다', () => {
    expect(skillsByLevel().map((g) => g.level)).toEqual(LEVEL_ORDER.filter((l) => skills.some((s) => s.level === l)));
    expect(skillsByLevel().flatMap((g) => g.items)).toHaveLength(skills.length);
  });
  it('저장소의 12개는 모두 사용자 확인을 마쳤다(2026-12-06)', () => {
    expect(unconfirmedSkills()).toEqual([]);
    const r = parseSkills(raw);
    if (!r.ok) throw new Error('parse');
    expect(skillsWarnings(r.file)).toEqual([]);
  });
  it('unconfirmedSkills 는 확인 안 된 id 를 돌려준다', () => {
    expect(unconfirmedSkills([{ ...base, confirmed: false }, { ...base, id: 'y', confirmed: true }] as never)).toEqual(['x-skill']);
  });
});
