import { describe, expect, it } from 'vitest';
import { instructionWords, scoreCandidates, tokenize, tokenMatches, toCandidate } from '../router';
import { CANDIDATES, FOLLOW_UP, LUNCH, SCHEDULE } from './helpers';

describe('말 나누기', () => {
  it('tokenize: NFKC·소문자, 글자·숫자 덩어리, 2자 이상, 중복 제거', () => {
    expect(tokenize('공개 일정이, 보드! Board board A')).toEqual(['공개', '일정이', '보드', 'board']);
  });
  it('tokenMatches: 같은 말이거나 접두어(한글 2자·영문 4자 이상)', () => {
    expect(tokenMatches('일정이', '일정')).toBe(true);
    expect(tokenMatches('boards', 'board')).toBe(true);
    expect(tokenMatches('revenue', 're')).toBe(false);
    expect(tokenMatches('보드에서', '대시보드')).toBe(false);
    expect(tokenMatches('meeting', 'me')).toBe(false);
  });
  it('instructionWords: 흔한 말(불용어)과 그 활용형을 뺀다', () => {
    expect(instructionWords('Please check the new demo for me')).toEqual([]);
    expect(instructionWords(SCHEDULE)).toEqual(['공개', '일정', '보드에서', '마감', '임박', '카드를']);
  });
});

describe('scoreCandidates', () => {
  it('키워드·분야 점수로 고르고 근거(일치한 말·점수 내역)를 남긴다', () => {
    const r = scoreCandidates(SCHEDULE, CANDIDATES);
    expect(r.selectedId).toBe('schedule-board');
    expect(r.intents).toEqual(['business-ops']);
    expect(r.ranked.map((x) => [x.id, x.score])).toEqual([['schedule-board', 13], ['agent-desk', 0], ['sales-studio', 0]]);
    expect(r.ranked[0].breakdown).toEqual({ keyword: 10, category: 3, stack: 0, context: 0 });
    expect(r.ranked[0].matched).toEqual(['공개', '일정', '보드에서', '마감', '카드를']);
  });
  it('영어 지시, 그리고 기술(stack) 이름 일치', () => {
    expect(scoreCandidates('Show the revenue trend dashboard', CANDIDATES).ranked[0]).toMatchObject({
      id: 'sales-studio',
      score: 9,
      breakdown: { keyword: 6, category: 3, stack: 0, context: 0 },
    });
    expect(scoreCandidates('에이전트 세션을 playwright 로 검증', CANDIDATES).ranked[0]).toMatchObject({
      id: 'agent-desk',
      score: 8,
      breakdown: { keyword: 4, category: 3, stack: 1, context: 0 },
    });
  });
  it('세션 맥락(이전 대상)은 3점: 맥락만으로도 이어서 고르지만, 키워드가 강하면 다른 대상이 이긴다', () => {
    expect(scoreCandidates(FOLLOW_UP, CANDIDATES).selectedId).toBeNull();
    const r = scoreCandidates(FOLLOW_UP, CANDIDATES, 'sales-studio');
    expect(r.selectedId).toBe('sales-studio');
    expect(r.ranked[0].breakdown).toEqual({ keyword: 0, category: 0, stack: 0, context: 3 });
    expect(scoreCandidates(SCHEDULE, CANDIDATES, 'sales-studio').selectedId).toBe('schedule-board');
  });
  it('맞는 말이 없거나 후보가 없으면 선정하지 않는다(동점은 id 순)', () => {
    const r = scoreCandidates(LUNCH, CANDIDATES);
    expect(r.selectedId).toBeNull();
    expect(r.intents).toEqual([]);
    expect(r.ranked.map((x) => x.id)).toEqual(['agent-desk', 'sales-studio', 'schedule-board']);
    expect(scoreCandidates(SCHEDULE, [])).toEqual({ ranked: [], selectedId: null, intents: ['business-ops'] });
  });
  it('상위 5개까지만 남긴다', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ ...CANDIDATES[0], id: `board-${i + 1}` }));
    expect(scoreCandidates(SCHEDULE, many).ranked.map((x) => x.id)).toEqual(['board-1', 'board-2', 'board-3', 'board-4', 'board-5']);
  });
});

describe('toCandidate', () => {
  it('manifest 의 제목·요약·기능 이름(ko·en)을 검색 글자로 모으고 수치를 옮긴다', () => {
    const base = {
      id: 'x-demo',
      title: { ko: '엑스 데모', en: 'X demo' },
      summary: { ko: '요약 글', en: 'Summary text' },
      category: 'analytics' as const,
      secondaryCategories: ['monitoring' as const],
      stack: ['React'],
      features: [
        { id: 'f1', kind: 'live' as const, label: { ko: '기능 하나', en: 'Feature one' } },
        { id: 'f2', kind: 'simulated' as const, label: { ko: '기능 둘', en: 'Feature two' } },
      ],
      automations: ['f2'],
      tests: { unit: 5, e2e: 2, updated: '2026-11-30' },
    };
    expect(toCandidate(base)).toEqual({
      id: 'x-demo',
      title: { ko: '엑스 데모', en: 'X demo' },
      category: 'analytics',
      secondaryCategories: ['monitoring'],
      stack: ['React'],
      text: '엑스 데모 X demo 요약 글 Summary text 기능 하나 Feature one 기능 둘 Feature two',
      featureCount: 2,
      automationCount: 1,
      tests: { unit: 5, e2e: 2 },
    });
    expect(toCandidate({ ...base, tests: undefined }).tests).toBeNull();
  });
});
