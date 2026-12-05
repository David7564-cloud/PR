import { describe, expect, it } from 'vitest';
import { createRandom } from '@synthetic/prng';
import { demoEmail, contentName, GENRES, managerName, MARKET_NAMES, slug, studioName, toLetters } from '@synthetic/names';

describe('명칭 생성', () => {
  it('파트너·콘텐츠 이름 형식과 고유성', () => {
    const r = createRandom(1);
    const used = new Set<string>();
    const names = Array.from({ length: 100 }, () => studioName(r, used));
    expect(new Set(names).size).toBe(100);
    names.forEach((n) => expect(n).toMatch(/^Studio [A-Z][a-z]+-\d{2}$/));
    expect(contentName(r, new Set())).toMatch(/^Project [A-Z][a-z]+ \d{2}$/);
  });
  it('유통 채널 이름은 두 단어 + (Demo) 표기만 쓴다', () => {
    MARKET_NAMES.forEach((m) => expect(m).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ \(Demo\)$/));
    MARKET_NAMES.forEach((m) => expect(m).not.toMatch(/market|store|apps?|play/i));
  });
  it('장르는 여러 콘텐츠 유형을 섞는다', () => {
    for (const type of ['Game', 'Webtoon', 'Music', 'Video', 'E-book', 'App']) expect(GENRES).toContain(type);
  });
  it('담당자 이름 A..Z, AA', () => {
    expect(toLetters(0)).toBe('A');
    expect(toLetters(25)).toBe('Z');
    expect(toLetters(26)).toBe('AA');
    expect(managerName(1)).toBe('Demo Manager B');
  });
  it('이메일은 example.com 만', () => {
    expect(demoEmail('Demo Manager A')).toBe('demo.manager.a@example.com');
    expect(demoEmail(slug('Studio Aster-07'))).toBe('studio.aster.07@example.com');
  });
});
