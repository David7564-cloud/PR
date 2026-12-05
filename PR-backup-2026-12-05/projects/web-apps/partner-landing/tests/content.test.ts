import { describe, expect, it } from 'vitest';
import { findExact, findTerms, loadDenylist } from '@security/scanner/denylist';
import { fill, isLandingLang, LANDING_CONTENT, LANDING_LANGS } from '../content';

/** 문자열 값의 경로 목록(배열은 인덱스 포함)과 값. */
function leaves(v: unknown, path = ''): [string, string][] {
  if (typeof v === 'string') return [[path, v]];
  if (Array.isArray(v)) return v.flatMap((x, i) => leaves(x, `${path}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => leaves(x, path ? `${path}.${k}` : k));
  return [];
}

describe('랜딩 콘텐츠', () => {
  it('네 언어 모두 같은 구조(키·배열 길이)', () => {
    const shape = (lang: (typeof LANDING_LANGS)[number]) => leaves(LANDING_CONTENT[lang]).map(([p]) => p).sort();
    for (const lang of LANDING_LANGS) expect(shape(lang), lang).toEqual(shape('ko'));
    expect(LANDING_CONTENT.ko.benefits).toHaveLength(3);
    expect(LANDING_CONTENT.ko.cases).toHaveLength(2);
    expect(LANDING_CONTENT.ko.faq).toHaveLength(3);
  });
  it('빈 문자열이 없고, 가상 채널 이름과 가상 표기가 들어 있다', () => {
    for (const lang of LANDING_LANGS) {
      for (const [p, s] of leaves(LANDING_CONTENT[lang])) expect(s.trim(), `${lang} ${p}`).not.toBe('');
      expect(LANDING_CONTENT[lang].hero.eyebrow).toContain('Orbit Channel (Demo)');
    }
  });
  it('외부 URL·example.com 외 이메일·긴 숫자열이 없다', () => {
    for (const lang of LANDING_LANGS) {
      for (const [p, s] of leaves(LANDING_CONTENT[lang])) {
        expect(s, `${lang} ${p}`).not.toMatch(/https?:|www\./i);
        expect(s, `${lang} ${p}`).not.toMatch(/@/);
        expect(s, `${lang} ${p}`).not.toMatch(/\d{5,}/);
      }
    }
  });
  it('isLandingLang · fill', () => {
    expect(LANDING_LANGS.every(isLandingLang)).toBe(true);
    expect(isLandingLang('fr')).toBe(false);
    expect(isLandingLang(undefined)).toBe(false);
    expect(fill(LANDING_CONTENT.en.form.success, { id: 'app-0001' })).toBe('Application saved. (Reference app-0001)');
    expect(fill('{a}-{b}', { a: 1 })).toBe('1-{b}');
  });
});

const denylist = loadDenylist();
// 금칙어 목록이 없는 환경(공개 저장소 클론 등)에서는 건너뛴다. security-check 는 목록이 없으면 실패한다.
describe.skipIf(!denylist)('랜딩 콘텐츠 금칙어 검사', () => {
  const hit = (s: string) => findTerms(s, denylist!).length > 0 || findExact(s, denylist!).length > 0;
  it('네 언어의 모든 문구에 금칙어가 없다', () => {
    const hits = LANDING_LANGS.flatMap((lang) =>
      leaves(LANDING_CONTENT[lang])
        .filter(([, s]) => hit(s))
        .map(([p]) => `${lang} ${p}`),
    );
    expect(hits).toEqual([]);
  });
  it('화면에서 이웃할 수 있는 두 문구를 이어 붙여도 금칙어가 없다(단어 경계 항목 대비)', () => {
    const hits: string[] = [];
    for (const lang of LANDING_LANGS) {
      const all = leaves(LANDING_CONTENT[lang]);
      for (const [pa, a] of all) {
        for (const [pb, b] of all) if (pa !== pb && hit(`${a}\n${b}`)) hits.push(`${lang} ${pa} + ${pb}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
