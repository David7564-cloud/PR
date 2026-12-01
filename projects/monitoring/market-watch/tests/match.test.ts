import { describe, expect, it } from 'vitest';
import { judge, MATCH_THRESHOLD, matchToCatalog, nameTokens, normalizeName, REVIEW_THRESHOLD, tokenSimilarity } from '../match';

describe('normalizeName·nameTokens', () => {
  it('대소문자·전각·기호·여러 칸 공백을 정리하고 글자와 숫자 사이를 띄운다', () => {
    expect(normalizeName('  PROJECT  Tide12 ')).toBe('project tide 12');
    expect(normalizeName('Tide 12 (Project)')).toBe('tide 12 project');
    expect(normalizeName('Ｐｒｏｊｅｃｔ Echo-05')).toBe('project echo 05');
    expect(normalizeName('')).toBe('');
  });
  it('토큰은 중복 없이 처음 나온 순서, 숫자는 앞자리 0 을 뗀다', () => {
    expect(nameTokens('Project Tide 07')).toEqual(['project', 'tide', '7']);
    expect(nameTokens('Echo echo 00')).toEqual(['echo', '0']);
    expect(nameTokens('  ')).toEqual([]);
  });
});

describe('정규화 보강(Unicode 숫자·아포스트로피)', () => {
  it('아포스트로피는 단어를 끊지 않는다', () => {
    expect(normalizeName("Tide's Echo")).toBe('tides echo');
    expect(normalizeName('Harbor’s Tide')).toBe('harbors tide');
    expect(nameTokens("Tide's")).toEqual(['tides']);
  });
  it('ASCII 가 아닌 십진 숫자도 값으로 맞추고 앞자리 0 을 뗀다', () => {
    expect(nameTokens('Project Tide ٠٧')).toEqual(['project', 'tide', '7']);
    expect(nameTokens('Echo ००')).toEqual(['echo', '0']);
    expect(tokenSimilarity('Project Tide 07', 'Project Tide ٧')).toBe(1);
    expect(tokenSimilarity('Project Tide 12', 'Project Tide ١٢')).toBe(1);
  });
});

describe('tokenSimilarity (Dice, 소수 둘째 자리)', () => {
  it('표기만 다른 같은 이름은 1, 접미어가 붙으면 0.86', () => {
    expect(tokenSimilarity('Project Tide 12', 'PROJECT TIDE 12')).toBe(1);
    expect(tokenSimilarity('Project Tide 12', 'Tide 12 (Project)')).toBe(1);
    expect(tokenSimilarity('Project Tide 12', 'Project Tide12')).toBe(1);
    expect(tokenSimilarity('Project Tide 07', 'Project Tide 7')).toBe(1);
    expect(tokenSimilarity('Project Tide 12', 'Project Tide 12 Plus')).toBe(0.86);
  });
  it('번호가 다르면 0.67, 단어 하나만 겹치면 0.4, 빈 이름은 0', () => {
    expect(tokenSimilarity('Project Tide 12', 'Project Tide 13')).toBe(0.67);
    expect(tokenSimilarity('Project Tide 12', 'Harbor Tide')).toBe(0.4);
    expect(tokenSimilarity('', 'Project Tide 12')).toBe(0);
  });
});

describe('judge', () => {
  it(`${MATCH_THRESHOLD} 이상 취급, ${REVIEW_THRESHOLD} 이상 확인 필요, 그 밖 미취급`, () => {
    expect([MATCH_THRESHOLD, REVIEW_THRESHOLD]).toEqual([0.8, 0.6]);
    expect(judge(0.8)).toBe('carried');
    expect(judge(0.79)).toBe('review');
    expect(judge(0.6)).toBe('review');
    expect(judge(0.59)).toBe('not-carried');
  });
});

describe('matchToCatalog', () => {
  const catalog = [
    { id: 'ttl-001', name: 'Project Tide 12' },
    { id: 'ttl-002', name: 'Project Echo 05' },
  ];
  it('가장 닮은 카탈로그 항목과 판정을 돌려주고, 미취급이면 후보를 비운다', () => {
    expect(matchToCatalog('Tide12 (Project)', catalog)).toEqual({ judgement: 'carried', score: 1, matchId: 'ttl-001', matchName: 'Project Tide 12' });
    expect(matchToCatalog('Project Tide 12 Plus', catalog)).toEqual({ judgement: 'carried', score: 0.86, matchId: 'ttl-001', matchName: 'Project Tide 12' });
    expect(matchToCatalog('Project Echo 06', catalog)).toEqual({ judgement: 'review', score: 0.67, matchId: 'ttl-002', matchName: 'Project Echo 05' });
    expect(matchToCatalog('Project Atlas 01', catalog)).toEqual({ judgement: 'not-carried', score: 0.33, matchId: null, matchName: null });
    expect(matchToCatalog('Harbor Legion', catalog)).toEqual({ judgement: 'not-carried', score: 0, matchId: null, matchName: null });
  });
  it('카탈로그가 비면 미취급 0', () => {
    expect(matchToCatalog('Project Tide 12', [])).toEqual({ judgement: 'not-carried', score: 0, matchId: null, matchName: null });
  });
});
