import { describe, expect, it } from 'vitest';
import {
  applyPatch, blankCard, byDateThenId, checkCustom, checkDateOrder, customValueOk, diffCard, isIsoDate, LIMITS, MAX_ALIASES, monthGrid, normalizeTitle, shiftMonth,
  validateCardPatch, validateNewCard, valueText, type FieldDef,
} from '../domain';
import { makeCard } from './helpers';

const FIELDS: FieldDef[] = [
  { id: 'fld-001', name: 'Platform', type: 'select', options: ['Mobile', 'PC'], hidden: false },
  { id: 'fld-002', name: 'Budget', type: 'number', options: [], hidden: false },
  { id: 'fld-003', name: 'Review day', type: 'date', options: [], hidden: true },
  { id: 'fld-004', name: 'Memo 2', type: 'text', options: [], hidden: false },
];
const AT = '2026-07-01T09:00:00.000Z';

describe('isIsoDate·normalizeTitle', () => {
  it('실제로 있는 날짜만', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-2-3')).toBe(false);
  });
  it('공백·대소문자를 맞춘다', () => {
    expect(normalizeTitle('  Project  Tide 01 ')).toBe('project tide 01');
  });
});

describe('validateCardPatch', () => {
  it('보낸 필드만 검증하고 다듬어 돌려준다', () => {
    const v = validateCardPatch({ title: ' Project Tide 02 ', collab: 'active', supports: ['banner', 'early-access', 'banner'], date: '' }, FIELDS);
    expect(v).toEqual({ ok: true, value: { title: 'Project Tide 02', collab: 'active', supports: ['early-access', 'banner'], date: '' } });
  });
  it('필드별 오류 코드', () => {
    const v = validateCardPatch(
      { title: '', kind: 'other', grade: 'z', date: '2026-02-30', earlyDate: 'soon', note: 'x'.repeat(501), country: 'MARS', supports: ['gift'], owner: 3, extra: 'y' },
      FIELDS,
    );
    expect(v).toEqual({
      ok: false,
      errors: {
        title: 'required',
        kind: 'invalid-value',
        grade: 'invalid-value',
        date: 'invalid-date',
        earlyDate: 'invalid-date',
        note: 'too-long',
        country: 'invalid-value',
        supports: 'invalid-value',
        owner: 'invalid-value',
        extra: 'unknown-field',
      },
    });
  });
  it('별칭: 빈 값은 빼고, 같은 값은 한 번, 6개 이상이면 too-many', () => {
    expect(validateCardPatch({ aliases: [' Project A 01 ', '', 'Project A 01'] }, FIELDS)).toEqual({ ok: true, value: { aliases: ['Project A 01'] } });
    const many = Array.from({ length: 6 }, (_, i) => `Project Alias ${String(i).padStart(2, '0')}`);
    expect(validateCardPatch({ aliases: many }, FIELDS)).toEqual({ ok: false, errors: { aliases: 'too-many' } });
    expect(validateCardPatch({ aliases: 'Project A 01' }, FIELDS)).toEqual({ ok: false, errors: { aliases: 'invalid-value' } });
  });
  it('상한: 메모·제목 길이와 별칭 수는 딱 맞으면 통과, 하나 넘으면 실패', () => {
    const aliases = (n: number) => Array.from({ length: n }, (_, i) => `Project Alias ${String(i).padStart(2, '0')}`);
    expect(validateCardPatch({ note: 'x'.repeat(LIMITS.note) }, FIELDS).ok).toBe(true);
    expect(validateCardPatch({ note: 'x'.repeat(LIMITS.note + 1) }, FIELDS)).toEqual({ ok: false, errors: { note: 'too-long' } });
    expect(validateCardPatch({ title: 'x'.repeat(LIMITS.title) }, FIELDS).ok).toBe(true);
    expect(validateCardPatch({ title: 'x'.repeat(LIMITS.title + 1) }, FIELDS)).toEqual({ ok: false, errors: { title: 'too-long' } });
    expect(validateCardPatch({ aliases: aliases(MAX_ALIASES) }, FIELDS)).toEqual({ ok: true, value: { aliases: aliases(MAX_ALIASES) } });
    expect(validateCardPatch({ aliases: aliases(MAX_ALIASES + 1) }, FIELDS)).toEqual({ ok: false, errors: { aliases: 'too-many' } });
  });
  it('빈 값을 허용하는 선택 필드', () => {
    expect(validateCardPatch({ grade: '', ageRating: '', country: '', genre: '' }, FIELDS).ok).toBe(true);
  });
});

describe('checkCustom·customValueOk', () => {
  it('형식별 검사, 빈 값은 지우기 표시로 남긴다', () => {
    expect(checkCustom({ 'fld-001': 'PC', 'fld-002': '12.5', 'fld-003': '2026-07-01', 'fld-004': 'hello' }, FIELDS)).toEqual({
      ok: true,
      value: { 'fld-001': 'PC', 'fld-002': '12.5', 'fld-003': '2026-07-01', 'fld-004': 'hello' },
    });
    expect(checkCustom({ 'fld-001': '' }, FIELDS)).toEqual({ ok: true, value: { 'fld-001': '' } });
    expect(checkCustom({ 'fld-001': 'Console', 'fld-002': '1e3', 'fld-003': '2026-13-01', 'fld-999': 'x' }, FIELDS)).toEqual({
      ok: false,
      errors: { 'custom:fld-001': 'invalid-value', 'custom:fld-002': 'invalid-value', 'custom:fld-003': 'invalid-date', 'custom:fld-999': 'unknown-field' },
    });
    expect(checkCustom('x', FIELDS)).toEqual({ ok: false, errors: { custom: 'invalid-value' } });
  });
  it('customValueOk', () => {
    expect(customValueOk(FIELDS[1], '-3')).toBe(true);
    expect(customValueOk(FIELDS[1], 'abc')).toBe(false);
    expect(customValueOk(FIELDS[3], 'anything')).toBe(true);
  });
});

describe('상품 ID·링크 형식과 날짜 순서', () => {
  it('상품 ID 는 pid-숫자4자리, 링크는 vstore/소문자-경로, 빈 값은 지우기로 받는다', () => {
    expect(validateCardPatch({ productId: ' pid-1234 ', link: 'vstore/project-tide-01' }, FIELDS)).toEqual({
      ok: true, value: { productId: 'pid-1234', link: 'vstore/project-tide-01' },
    });
    expect(validateCardPatch({ productId: '', link: ' ' }, FIELDS)).toEqual({ ok: true, value: { productId: '', link: '' } });
    for (const productId of ['Pid-1234', 'pid-123', 'pid-12345', 'pid-1234-5', 'abc', 'pid 1234']) {
      expect(validateCardPatch({ productId }, FIELDS), productId).toEqual({ ok: false, errors: { productId: 'invalid-value' } });
    }
    for (const link of ['vstore/', 'vstore/X', 'vstore/a/b', 'vstore/a-', 'vstore/-a', 'vstore/a--b', 'scheme:vstore/a', 'vstore/a_b']) {
      expect(validateCardPatch({ link }, FIELDS), link).toEqual({ ok: false, errors: { link: 'invalid-value' } });
    }
  });
  it('되돌림(restore) 모드는 상품 ID·링크 형식을 보지 않는다(예전 모습 그대로 되살린다)', () => {
    expect(validateCardPatch({ productId: 'legacy-01', link: 'old/link' }, FIELDS, 'restore')).toEqual({
      ok: true, value: { productId: 'legacy-01', link: 'old/link' },
    });
    expect(validateCardPatch({ productId: 'x'.repeat(LIMITS.productId + 1) }, FIELDS, 'restore')).toEqual({ ok: false, errors: { productId: 'too-long' } });
  });
  it('checkDateOrder: 선공개 시작일이 공개 예정일보다 늦으면 earlyDate 오류, 같거나 한쪽이 비면 통과', () => {
    // 코드 변경(#66): 화면이 날짜 순서 전용 문구를 보이도록 일반 invalid-value 대신 after-date 를 쓴다.
    expect(checkDateOrder({ date: '2026-08-10', earlyDate: '2026-08-11' })).toEqual({ earlyDate: 'after-date' });
    expect(checkDateOrder({ date: '2026-08-10', earlyDate: '2026-08-10' })).toEqual({});
    expect(checkDateOrder({ date: '2026-08-10', earlyDate: '2026-08-01' })).toEqual({});
    expect(checkDateOrder({ date: '', earlyDate: '2026-08-01' })).toEqual({});
    expect(checkDateOrder({ date: '2026-08-10', earlyDate: '' })).toEqual({});
  });
});

describe('validateNewCard', () => {
  it('제목이 꼭 있어야 한다', () => {
    expect(validateNewCard({ partner: 'Studio Iris-01' }, FIELDS)).toEqual({ ok: false, errors: { title: 'required' } });
    expect(validateNewCard({ title: 'Project Tide 05' }, FIELDS)).toEqual({ ok: true, value: { title: 'Project Tide 05' } });
  });
});

describe('applyPatch·diffCard', () => {
  it('협업 상태가 바뀌면 상태 시작일을 오늘로, 사용자 정의 빈 값은 지운다', () => {
    const card = makeCard({ collab: 'review', statusSince: '2026-06-01', custom: { 'fld-001': 'PC', 'fld-004': 'a' } });
    const next = applyPatch(card, { collab: 'active', custom: { 'fld-001': '', 'fld-002': '7' } }, '2026-06-30', AT);
    expect(next.collab).toBe('active');
    expect(next.statusSince).toBe('2026-06-30');
    expect(next.custom).toEqual({ 'fld-004': 'a', 'fld-002': '7' });
    expect(next.updatedAt).toBe(AT);
    expect(card.custom).toEqual({ 'fld-001': 'PC', 'fld-004': 'a' });
    expect(applyPatch(card, { collab: 'review' }, '2026-06-30', AT).statusSince).toBe('2026-06-01');
  });
  it('diffCard: 바뀐 필드만, 배열은 쉼표로, 사용자 정의는 custom:<id>', () => {
    const a = makeCard({ supports: ['banner'], custom: { 'fld-001': 'PC' } });
    const b = makeCard({ owner: 'Demo Manager B', supports: ['early-access', 'banner'], custom: { 'fld-002': '3' } });
    expect(diffCard(a, b)).toEqual([
      { field: 'owner', from: 'Demo Manager A', to: 'Demo Manager B' },
      { field: 'supports', from: 'banner', to: 'early-access, banner' },
      { field: 'custom:fld-001', from: 'PC', to: '' },
      { field: 'custom:fld-002', from: '', to: '3' },
    ]);
    expect(diffCard(null, makeCard({ title: 'Project A 01', link: '' })).map((c) => c.field)).not.toContain('link');
    expect(diffCard(a, null).find((c) => c.field === 'title')).toEqual({ field: 'title', from: 'Project Tide 01', to: '' });
    expect(diffCard(null, null)).toEqual([]);
  });
  it('blankCard·valueText', () => {
    const c = blankCard('card-009', '2026-06-30', AT);
    expect(c).toMatchObject({ id: 'card-009', source: 'manual', collab: 'undecided', statusSince: '2026-06-30', date: '', supports: [], custom: {} });
    expect(valueText(makeCard({ aliases: ['Project B 02', 'Project C 03'] }), 'aliases')).toBe('Project B 02, Project C 03');
    expect(valueText(makeCard({ custom: { 'fld-001': 'PC' } }), 'custom:fld-001')).toBe('PC');
  });
});

describe('정렬·월 격자', () => {
  it('byDateThenId: 날짜 순, 날짜 미정은 맨 뒤', () => {
    const cards = [makeCard({ id: 'card-003', date: '' }), makeCard({ id: 'card-002', date: '2026-07-02' }), makeCard({ id: 'card-001', date: '2026-07-02' })];
    expect([...cards].sort(byDateThenId).map((c) => c.id)).toEqual(['card-001', 'card-002', 'card-003']);
  });
  it('monthGrid·shiftMonth', () => {
    const weeks = monthGrid('2026-06');
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([null, '2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06']);
    expect(weeks[4]).toEqual(['2026-06-28', '2026-06-29', '2026-06-30', null, null, null, null]);
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});
