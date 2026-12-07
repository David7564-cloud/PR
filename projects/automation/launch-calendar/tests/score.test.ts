import { describe, expect, it } from 'vitest';
import { createMockLLM } from '@shared/engine/llm';
import { GENRES } from '@synthetic/names';
import { API, type BoardData, type HistoryEntry } from '../domain';
import {
  CORE_FIELDS, GENRE_DEMAND, gradeFor, parseScoreResult, SCORE_ITEMS, SCORE_TASK, SCORE_WEIGHTS, scoreCard, scoreFromInput, type ScoreResult,
} from '../score';
import { setup } from './api-helpers';
import { FAST_LLM, makeCard } from './helpers';

const TODAY = '2026-06-30';

describe('scoreCard', () => {
  it('같은 카드·오늘·시드면 같은 결과, 항목은 0~100, 적합도는 40~90', () => {
    const card = makeCard();
    const a = scoreCard(card, TODAY, 42);
    expect(scoreCard(card, TODAY, 42)).toEqual(a);
    for (const k of SCORE_ITEMS) {
      expect(a.items[k]).toBeGreaterThanOrEqual(0);
      expect(a.items[k]).toBeLessThanOrEqual(100);
    }
    expect(a.items.fit).toBeGreaterThanOrEqual(40);
    expect(a.items.fit).toBeLessThanOrEqual(90);
  });
  it('가중치 합은 1, 총점은 가중 합의 반올림, 등급은 총점에서', () => {
    expect(SCORE_ITEMS.reduce((s, k) => s + SCORE_WEIGHTS[k], 0)).toBeCloseTo(1);
    const r = scoreCard(makeCard(), TODAY, 42);
    expect(r.total).toBe(Math.round(SCORE_ITEMS.reduce((s, k) => s + SCORE_WEIGHTS[k] * r.items[k], 0)));
    expect(r.grade).toBe(gradeFor(r.total));
    expect(r.cardId).toBe('card-001');
  });
  it('수요는 장르, 시기는 D-day 구간', () => {
    expect(scoreCard(makeCard({ genre: 'Game' }), TODAY, 1).items.demand).toBe(80);
    expect(scoreCard(makeCard({ genre: '' }), TODAY, 1).items.demand).toBe(50);
    const timing = (date: string) => scoreCard(makeCard({ date }), TODAY, 1).items.timing;
    expect(timing('')).toBe(30);
    expect(timing('2026-06-29')).toBe(20);
    expect(timing('2026-06-30')).toBe(90);
    expect(timing('2026-07-30')).toBe(90);
    expect(timing('2026-07-31')).toBe(70);
    expect(timing('2026-09-28')).toBe(70);
    expect(timing('2026-09-29')).toBe(50);
  });
  it('준비도·신뢰도는 채운 핵심 필드 비율, 지원 항목이 많을수록 지원 점수가 낮다', () => {
    expect(CORE_FIELDS).toHaveLength(8);
    expect(scoreCard(makeCard({ link: 'vstore/project-tide-01' }), TODAY, 1)).toMatchObject({ items: { readiness: 100 }, confidence: 1 });
    expect(scoreCard(makeCard({ productId: '', link: '', partner: '', country: '' }), TODAY, 1)).toMatchObject({ items: { readiness: 50 }, confidence: 0.75 });
    expect(scoreCard(makeCard({ supports: ['banner', 'coupon'] }), TODAY, 1).items.support).toBe(60);
  });
  it('추정 등급 경계', () => {
    expect([80, 79, 65, 64, 50, 49, 35, 34].map(gradeFor)).toEqual(['s', 'a', 'a', 'b', 'b', 'c', 'c', 'd']);
  });
  it('scoreFromInput·parseScoreResult: 모양이 맞을 때만 통과', () => {
    const r = scoreCard(makeCard(), TODAY, 42);
    expect(scoreFromInput(JSON.stringify({ card: makeCard(), today: TODAY }), 42)).toEqual(r);
    expect(scoreFromInput('not json', 42)).toBeNull();
    expect(scoreFromInput(JSON.stringify({ today: TODAY }), 42)).toBeNull();
    expect(parseScoreResult(r)).toEqual(r);
    for (const bad of [null, 'x', {}, { ...r, total: 101 }, { ...r, confidence: 2 }, { ...r, grade: 'z' }, { ...r, items: { ...r.items, fit: -1 } }]) {
      expect(parseScoreResult(bad)).toBeNull();
    }
  });
  it('입력·응답의 id·오늘 값 모양이 틀리면 null', () => {
    expect(scoreFromInput(JSON.stringify({ card: makeCard() }), 42)).toBeNull();
    expect(scoreFromInput(JSON.stringify({ card: { ...makeCard(), id: 1 }, today: TODAY }), 42)).toBeNull();
    expect(parseScoreResult({ ...scoreCard(makeCard(), TODAY, 42), cardId: 1 })).toBeNull();
  });
  it('parseScoreResult: 등급이 총점과 맞지 않으면 거부', () => {
    const r = scoreCard(makeCard(), TODAY, 42);
    expect(parseScoreResult({ ...r, total: 10, grade: 's' })).toBeNull();
    expect(parseScoreResult({ ...r, total: 10, grade: 'd' })).toEqual({ ...r, total: 10, grade: 'd' });
  });
  it('장르 수요표: 합성 데이터의 장르가 모두 있고, 객체 기본 속성 이름은 기본값', () => {
    for (const g of GENRES) expect(Object.hasOwn(GENRE_DEMAND, g)).toBe(true);
    expect(scoreCard(makeCard({ genre: 'toString' }), TODAY, 42).items.demand).toBe(50);
    expect(scoreCard(makeCard({ genre: 'constructor' }), TODAY, 42).items.demand).toBe(50);
  });
  it('고정 카드 하나의 값: 항목·총점·신뢰도·등급', () => {
    expect(scoreCard(makeCard(), TODAY, 42)).toEqual({
      cardId: 'card-001',
      items: { fit: 65, demand: 80, timing: 90, readiness: 88, support: 100 },
      total: 83,
      confidence: 0.94,
      grade: 's',
    });
  });
  it('적합도는 카드 id 로도 갈린다', () => {
    const fit = (id: string) => scoreCard(makeCard({ id }), TODAY, 42).items.fit;
    expect([fit('card-001'), fit('card-002'), fit('card-003'), fit('card-010')]).toEqual([65, 62, 68, 42]);
  });
  it('핵심 필드가 모두 빈 카드: 준비도 0, 검증 통과', () => {
    const empty = makeCard(Object.fromEntries(CORE_FIELDS.map((f) => [f, ''])));
    const r = scoreCard(empty, TODAY, 42);
    expect(r).toEqual({
      cardId: 'card-001',
      items: { fit: 65, demand: 50, timing: 30, readiness: 0, support: 100 },
      total: 47,
      confidence: 0.5,
      grade: 'c',
    });
    expect(parseScoreResult(r)).toEqual(r);
  });
});

describe('점수 API', () => {
  it('카드 점수를 돌려주고 카드·이력은 바꾸지 않는다', async () => {
    const { call } = setup();
    const { cards, today } = await call<BoardData>(`GET ${API}/board`);
    const history = await call<HistoryEntry[]>(`GET ${API}/history`);
    const r = await call<ScoreResult>(`POST ${API}/cards/${cards[0].id}/score`);
    expect(r).toEqual(scoreCard(cards[0], today, 42));
    expect(await call<HistoryEntry[]>(`GET ${API}/history`)).toEqual(history);
    expect((await call<BoardData>(`GET ${API}/board`)).cards).toEqual(cards);
  });
  it('없는 카드는 NOT_FOUND', async () => {
    const { call } = setup();
    await expect(call(`POST ${API}/cards/card-999/score`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('AI 시뮬레이션 응답 모양이 틀리면 INVALID_OUTPUT', async () => {
    const llm = createMockLLM({ seed: 42, ...FAST_LLM });
    llm.register(SCORE_TASK, () => ({ output: 'x', data: { nope: 1 } }));
    const { call } = setup('normal', 42, llm);
    await expect(call(`POST ${API}/cards/card-001/score`)).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
  });
  it('AI 시뮬레이션 응답의 카드 id 가 요청과 다르면 INVALID_OUTPUT', async () => {
    const other = scoreCard(makeCard({ id: 'card-002' }), TODAY, 42);
    const llm = createMockLLM({ seed: 42, ...FAST_LLM });
    llm.register(SCORE_TASK, () => ({ output: JSON.stringify(other), data: other }));
    const { call } = setup('normal', 42, llm);
    await expect(call(`POST ${API}/cards/card-001/score`)).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
  });
});
