import { createRandom, hashSeed } from '@synthetic/prng';
import { GRADES, type Card, type Grade } from './domain';
import { dday } from './rules';

/** MockLLM task 이름. */
export const SCORE_TASK = 'launch-calendar.score';
export const SCORE_ITEMS = ['fit', 'demand', 'timing', 'readiness', 'support'] as const;
export type ScoreItem = (typeof SCORE_ITEMS)[number];
/** 항목 가중치. 합은 1(이 데모에서 정한 값). */
export const SCORE_WEIGHTS: Record<ScoreItem, number> = { fit: 0.25, demand: 0.2, timing: 0.2, readiness: 0.2, support: 0.15 };
/** 장르별 수요 점수(이 데모에서 정한 값). 목록에 없는 장르와 빈 값은 DEFAULT_DEMAND. */
export const GENRE_DEMAND: Readonly<Record<string, number>> = {
  Game: 80, Webtoon: 70, Video: 65, App: 60, Music: 55, Education: 50, 'E-book': 45, Lifestyle: 40,
};
export const DEFAULT_DEMAND = 50;
/** 추정 등급 경계: 총점이 min 이상이면 그 등급(이 데모에서 정한 값). 어느 경계도 넘지 못하면 d. */
export const GRADE_CUTS: readonly { grade: Grade; min: number }[] = [
  { grade: 's', min: 80 },
  { grade: 'a', min: 65 },
  { grade: 'b', min: 50 },
  { grade: 'c', min: 35 },
];
/** 준비도에 보는 핵심 필드. */
export const CORE_FIELDS = ['productId', 'link', 'partner', 'country', 'owner', 'genre', 'ageRating', 'date'] as const;

export interface ScoreResult {
  cardId: string;
  items: Record<ScoreItem, number>;
  total: number;
  /** 0~1. 핵심 필드를 많이 채울수록 높다. */
  confidence: number;
  grade: Grade;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function gradeFor(total: number): Grade {
  return GRADE_CUTS.find((c) => total >= c.min)?.grade ?? 'd';
}

/** 공개 시기 점수: 날짜 미정 30, 지남 20, 30일 안 90, 90일 안 70, 그 뒤 50(이 데모에서 정한 값). */
function timingScore(d: number | null): number {
  if (d === null) return 30;
  if (d < 0) return 20;
  if (d <= 30) return 90;
  if (d <= 90) return 70;
  return 50;
}

/**
 * 규칙 기반 우선순위 점수(MockLLM 규칙). 같은 카드·오늘·시드면 같은 결과다. 실제 AI 를 부르지 않는다.
 * 적합도(fit)는 시드와 카드 id 로 정한 값(40~90, 이 데모에서 정한 범위), 나머지는 카드 값에서 계산한다.
 * 신뢰도는 0.5 + 0.5 × 핵심 필드를 채운 비율(이 데모에서 정한 식).
 * 지원 점수: 지원 항목 하나에 20점씩 낮춘다(이 데모에서 정한 값).
 */
export function scoreCard(card: Card, today: string, seed: number): ScoreResult {
  const ratio = CORE_FIELDS.filter((f) => card[f] !== '').length / CORE_FIELDS.length;
  const items: Record<ScoreItem, number> = {
    fit: 40 + createRandom(hashSeed(seed, `score:${card.id}`)).int(0, 50),
    demand: Object.hasOwn(GENRE_DEMAND, card.genre) ? GENRE_DEMAND[card.genre] : DEFAULT_DEMAND,
    timing: timingScore(dday(card, today)),
    readiness: Math.round(100 * ratio),
    support: Math.max(0, 100 - 20 * card.supports.length),
  };
  const total = Math.round(SCORE_ITEMS.reduce((sum, k) => sum + SCORE_WEIGHTS[k] * items[k], 0));
  return { cardId: card.id, items, total, confidence: round2(0.5 + 0.5 * ratio), grade: gradeFor(total) };
}

/** MockLLM 입력(JSON 글자 `{ card, today }`)을 점수로. 입력 모양이 틀리면 null. */
export function scoreFromInput(input: string, seed: number): ScoreResult | null {
  try {
    const o = JSON.parse(input) as { card?: Card; today?: unknown };
    if (typeof o.card !== 'object' || o.card === null || typeof o.card.id !== 'string' || typeof o.today !== 'string') return null;
    return scoreCard(o.card, o.today, seed);
  } catch {
    return null;
  }
}

const inRange = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;

/** AI 시뮬레이션 응답(`LLMResponse.data`) 검증. 실제 LLM 으로 바꿔도 같은 검증을 거치게 하려는 경계다. */
export function parseScoreResult(data: unknown): ScoreResult | null {
  if (typeof data !== 'object' || data === null) return null;
  const o = data as Record<string, unknown>;
  const items = o.items;
  if (typeof o.cardId !== 'string' || typeof items !== 'object' || items === null) return null;
  const rec = items as Record<string, unknown>;
  if (!SCORE_ITEMS.every((k) => inRange(rec[k], 100))) return null;
  const { total, confidence, grade } = o;
  if (!inRange(total, 100) || !inRange(confidence, 1)) return null;
  if (typeof grade !== 'string' || !(GRADES as readonly string[]).includes(grade)) return null;
  if (grade !== gradeFor(total)) return null;
  const out = Object.fromEntries(SCORE_ITEMS.map((k) => [k, rec[k] as number])) as Record<ScoreItem, number>;
  return { cardId: o.cardId, items: out, total, confidence, grade: grade as Grade };
}
