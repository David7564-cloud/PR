import { describe, expect, it } from 'vitest';
import { classifyMatch, levenshtein, matchPartner, nameKey, similarity } from '../matching';

const partners = [
  { name: 'Studio Aster-07', email: 'studio.aster.07@example.com' },
  { name: 'Studio Rook-12', email: 'studio.rook.12@example.com' },
];

describe('nameKey', () => {
  it('대소문자·띄어쓰기·어순·기호·studio/demo 를 흡수한다', () => {
    for (const n of ['Studio Aster-07', 'STUDIO ASTER 07', 'Aster-07 Studio', 'Studio Aster07', 'Studio Aster-07 (Demo)']) {
      expect(nameKey(n), n).toBe('aster07');
    }
    expect(nameKey('Studio Aster-08')).toBe('aster08');
  });
});

describe('nameKey: 로마자 밖 이름', () => {
  it('어느 문자 체계의 글자·숫자든 남긴다(한글·가나·한자·전각 숫자)', () => {
    expect(nameKey('별빛 스튜디오-07')).toBe('별빛스튜디오07');
    expect(nameKey('ほし工房 １２')).toBe('ほし工房12');
    expect(nameKey('Studio 별빛-07')).toBe('별빛07');
  });
  it('흔한 단어만 있으면 그 단어로 비교하고, 글자·숫자가 없으면 빈 키', () => {
    expect(nameKey('Studio')).toBe('studio');
    expect(nameKey('STUDIO (Demo)')).toBe('studiodemo');
    expect(nameKey('★ ☆')).toBe('');
  });
  it('한글 이름도 표기 차이를 흡수해 일치한다', () => {
    expect(matchPartner({ name: '별빛-07', email: null }, [{ name: '별빛 07', email: 'p@example.com' }])).toEqual({
      partnerName: '별빛 07',
      score: 1,
      by: 'name',
    });
  });
});

describe('levenshtein·similarity', () => {
  it('편집 거리와 0~1 유사도(소수 둘째 자리)', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(similarity('aster07', 'aster08')).toBe(0.86);
    expect(similarity('gale11', 'gale12')).toBe(0.83);
    expect(similarity('aster07', 'aster07')).toBe(1);
    expect(similarity('', 'a')).toBe(0);
  });
});

describe('matchPartner·classifyMatch', () => {
  it('표기만 다른 이름은 1.0 으로 일치', () => {
    expect(matchPartner({ name: 'Aster-07 Studio', email: null }, partners)).toEqual({ partnerName: 'Studio Aster-07', score: 1, by: 'name' });
  });
  it('주소가 같으면 이름과 무관하게 일치', () => {
    expect(matchPartner({ name: 'Studio Pebble-33', email: 'Studio.Rook.12@example.com' }, partners)).toEqual({
      partnerName: 'Studio Rook-12',
      score: 1,
      by: 'email',
    });
  });
  it('번호만 다른 근접 이름은 확인 필요 구간, 무관한 이름은 null', () => {
    expect(matchPartner({ name: 'Studio Aster-08', email: null }, partners)).toEqual({ partnerName: 'Studio Aster-07', score: 0.86, by: 'name' });
    expect(matchPartner({ name: 'Studio Pebble-33', email: 'studio.pebble.33@example.com' }, partners)).toBeNull();
    expect(matchPartner({ name: 'Studio Pebble-33', email: null }, [])).toBeNull();
  });
  it('분류: 0.9 이상 제외, 0.75 이상 확인 필요, 그 밖은 통과', () => {
    expect(classifyMatch(null)).toBe('clear');
    expect(classifyMatch({ partnerName: 'x', score: 1, by: 'email' })).toBe('exclude');
    expect(classifyMatch({ partnerName: 'x', score: 0.9, by: 'name' })).toBe('exclude');
    expect(classifyMatch({ partnerName: 'x', score: 0.86, by: 'name' })).toBe('review');
  });
});
