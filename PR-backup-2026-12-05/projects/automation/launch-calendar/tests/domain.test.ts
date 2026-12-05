import { describe, expect, it } from 'vitest';
import { toCsv } from '@shared/demo-kit/csv';
import {
  CARD_CSV_COLUMNS, cardsByStage, cardsOnDate, diffCards, dueItems, findDuplicates, isIsoDate, monthGrid, normalizeTitle,
  shiftMonth, stageForDate, syncShouldFail, toInput, validateApproval, validateCardInput,
} from '../domain';
import { makeCard } from './helpers';

const TODAY = '2026-06-30';

describe('isIsoDate', () => {
  it('실제로 있는 YYYY-MM-DD 만 참', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('2026-1-01')).toBe(false);
    expect(isIsoDate('')).toBe(false);
  });
});

describe('validateCardInput', () => {
  it('정상 입력은 앞뒤 공백을 지워 통과', () => {
    expect(validateCardInput({ title: '  A  ', partner: '', contentType: '', stage: 'live', date: '2026-07-01', owner: '', note: '' })).toEqual({
      ok: true,
      value: { title: 'A', partner: '', contentType: '', stage: 'live', date: '2026-07-01', owner: '', note: '' },
    });
  });
  it('필드별 오류 코드', () => {
    expect(validateCardInput({ title: '', date: '2026-02-30', stage: 'nope', note: 'x'.repeat(501) })).toEqual({
      ok: false,
      errors: { title: 'required', date: 'invalid-date', stage: 'invalid-stage', note: 'too-long' },
    });
  });
  it('객체가 아니면 필수 항목이 모두 빠진 것으로 본다', () => {
    const r = validateCardInput(null);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toMatchObject({ title: 'required', date: 'required', stage: 'invalid-stage' });
  });
});

describe('validateApproval', () => {
  it('새 카드는 제목·날짜가 필요', () => {
    expect(validateApproval({ mode: 'create', title: '', date: '' })).toEqual({ ok: false, errors: { title: 'required', date: 'required' } });
    expect(validateApproval({ mode: 'create', title: 'A', date: '2026-07-01', partner: ' P ' })).toEqual({
      ok: true,
      value: { mode: 'create', cardId: '', title: 'A', date: '2026-07-01', partner: 'P' },
    });
  });
  it('기존 카드 갱신은 cardId·날짜가 필요하고 제목은 없어도 된다', () => {
    expect(validateApproval({ mode: 'update', date: '2026-07-01' })).toEqual({ ok: false, errors: { cardId: 'required' } });
    expect(validateApproval({ mode: 'update', cardId: 'card-001', date: 'x' })).toEqual({ ok: false, errors: { date: 'invalid-date' } });
    expect(validateApproval({ mode: 'update', cardId: 'card-001', date: '2026-07-01' }).ok).toBe(true);
  });
  it('mode 는 create·update 만 허용한다(알 수 없거나 없으면 invalid-mode)', () => {
    expect(validateApproval({ mode: 'nope', title: 'A', date: '2026-07-01' })).toEqual({ ok: false, errors: { mode: 'invalid-mode' } });
    expect(validateApproval({ title: 'A', date: '2026-07-01' })).toEqual({ ok: false, errors: { mode: 'invalid-mode' } });
  });
});

describe('diffCards', () => {
  it('생성은 비어 있지 않은 필드만, 수정은 바뀐 필드만', () => {
    const input = toInput(makeCard());
    expect(diffCards(null, input).map((c) => c.field)).toEqual(['title', 'partner', 'contentType', 'stage', 'date', 'owner']);
    expect(diffCards(input, { ...input, title: 'B' })).toEqual([{ field: 'title', from: 'Project Tide 01', to: 'B' }]);
    expect(diffCards(input, input)).toEqual([]);
  });
});

describe('findDuplicates', () => {
  const cards = [
    makeCard({ id: 'card-001', title: 'Project Tide 01' }),
    makeCard({ id: 'card-002', title: 'Other', partner: 'Studio Rook-02', date: '2026-08-01' }),
  ];
  it('제목(대소문자·공백 무시) 또는 같은 파트너·날짜', () => {
    expect(findDuplicates({ title: '  project   tide 01 ', date: '2026-09-09', partner: null }, cards)).toEqual([
      { cardId: 'card-001', title: 'Project Tide 01', date: '2026-07-05', reason: 'same-title' },
    ]);
    expect(findDuplicates({ title: 'New', date: '2026-08-01', partner: 'Studio Rook-02' }, cards)).toEqual([
      { cardId: 'card-002', title: 'Other', date: '2026-08-01', reason: 'same-partner-date' },
    ]);
    expect(findDuplicates({ title: 'New', date: '2026-08-01', partner: null }, cards)).toEqual([]);
    expect(normalizeTitle(' A  B ')).toBe('a b');
  });
});

describe('일정 규칙', () => {
  it('stageForDate: 오늘 이후는 사전 등록, 오늘까지는 공개', () => {
    expect(stageForDate('2026-07-01', TODAY)).toBe('preregister');
    expect(stageForDate(TODAY, TODAY)).toBe('launched');
  });
  it('dueItems: 공개 전 단계만, 14일 이내 + 지연, 날짜순', () => {
    const cards = [
      makeCard({ id: 'card-001', stage: 'contract', date: '2026-07-05' }),
      makeCard({ id: 'card-002', stage: 'preregister', date: '2026-07-20' }),
      makeCard({ id: 'card-003', stage: 'discovery', date: '2026-06-25' }),
      makeCard({ id: 'card-004', stage: 'live', date: '2026-07-01' }),
    ];
    expect(dueItems(cards, TODAY).map((d) => [d.card.id, d.days])).toEqual([
      ['card-003', -5],
      ['card-001', 5],
    ]);
  });
  it('cardsByStage: 모든 단계 키, 날짜순', () => {
    const g = cardsByStage([makeCard({ id: 'card-002', date: '2026-07-09' }), makeCard({ id: 'card-001', date: '2026-07-01' })]);
    expect(Object.keys(g)).toEqual(['discovery', 'contract', 'preregister', 'launched', 'live', 'ended']);
    expect(g.contract.map((c) => c.id)).toEqual(['card-001', 'card-002']);
  });
  it('monthGrid·shiftMonth·cardsOnDate', () => {
    const weeks = monthGrid('2026-06');
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([null, '2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06']);
    expect(weeks[4]).toEqual(['2026-06-28', '2026-06-29', '2026-06-30', null, null, null, null]);
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    const map = cardsOnDate([makeCard({ date: '2026-06-10' }), makeCard({ id: 'card-002', date: '2026-07-10' })], '2026-06');
    expect([...map.keys()]).toEqual(['2026-06-10']);
  });
  it('syncShouldFail: 오류 시나리오의 1차 시도와 3번째 실행', () => {
    expect(syncShouldFail('normal', 3, 1)).toBe(false);
    expect(syncShouldFail('error', 1, 1)).toBe(true);
    expect(syncShouldFail('error', 1, 2)).toBe(false);
    expect(syncShouldFail('error', 3, 2)).toBe(true);
    expect(syncShouldFail('error', 3, 3)).toBe(true);
  });
});

describe('CSV 열', () => {
  it('머리글 순서', () => {
    expect(toCsv([makeCard()], CARD_CSV_COLUMNS).split('\r\n')[0]).toBe('id,title,partner,content_type,stage,date,owner,note,source,updated_at');
  });
});
