import { describe, expect, it } from 'vitest';
import profileJson from '@shared/content/profile.json';
import { parseProfile, profileRefErrors } from '@shared/content/schema';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const base = () => JSON.parse(JSON.stringify(profileJson)) as Record<string, any>;
const ALL = ['launch-calendar', 'agent-office', 'revenue-analytics', 'market-watch', 'partner-outreach', 'partner-landing', 'design-review-skill', 'candidate-grading-design'];

describe('profile 스키마', () => {
  it('저장소 profile.json 은 유효', () => {
    const r = parseProfile(profileJson);
    expect(r.ok ? [] : r.errors).toEqual([]);
  });
  it('연락처는 github 만(email 거부)', () => {
    const p = base();
    p.contact.email = 'someone@example.com';
    expect(parseProfile(p).ok).toBe(false);
  });
  it('github 은 github.com/<계정> 형식만', () => {
    const p = base();
    p.contact.github = 'https://example.com/x';
    expect(parseProfile(p).ok).toBe(false);
  });
  it('저장소 github 값은 계정 형식(끝 슬래시 없음)', () => {
    expect(profileJson.contact.github).toMatch(/^https:\/\/github\.com\/[A-Za-z0-9-]+$/);
  });
  it('끝이 시작보다 앞서면 거부', () => {
    const p = base();
    p.careers[0].end = '2000-01';
    expect(parseProfile(p).ok).toBe(false);
  });
  it('회사명 같은 알 수 없는 키 거부', () => {
    const p = base();
    p.careers[0].company = 'X';
    expect(parseProfile(p).ok).toBe(false);
  });
  it('없는 프로젝트 참조를 찾는다', () => {
    const r = parseProfile(profileJson);
    if (!r.ok) throw new Error('invalid');
    const errs = profileRefErrors(r.profile, ['agent-office']);
    expect(errs.some((x) => x.startsWith('featured'))).toBe(true);
    expect(errs.some((x) => x.startsWith('careers'))).toBe(true);
  });
  it('모든 참조가 있으면 오류 없음', () => {
    const r = parseProfile(profileJson);
    if (!r.ok) throw new Error('invalid');
    expect(profileRefErrors(r.profile, ALL)).toEqual([]);
  });
});
