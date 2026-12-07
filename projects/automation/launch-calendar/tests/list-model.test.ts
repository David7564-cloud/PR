import { describe, expect, it } from 'vitest';
import { toCsv } from '@shared/demo-kit/csv';
import type { FieldDef } from '../domain';
import type { Labels } from '../src/labels';
import {
  activeFilterCount, columnKeys, CORE_COLUMNS, csvColumns, defaultColumns, EMPTY, isFilterable, matchesFilters, MAX_WIDTH, MIN_WIDTH, moveColumn, NO_FILTERS,
  periodBounds, periodPresets, resizeColumn, sanitizeColumns, sanitizeFilters, sortCards, toggleColumn, valueOptions, type ListFilters,
} from '../src/listModel';
import { makeCard } from './helpers';

const TODAY = '2026-06-30';
const FIELDS: FieldDef[] = [
  { id: 'fld-001', name: 'Platform', type: 'select', options: ['Mobile', 'PC'], hidden: false },
  { id: 'fld-002', name: 'Budget', type: 'number', options: [], hidden: false },
  { id: 'fld-003', name: 'Secret', type: 'text', options: [], hidden: true },
];
/** 화면 이름 대신 코드를 그대로 돌려주는 가짜 이름표(빈 값은 '-'). */
const same = (v: string) => v || '-';
const L: Labels = {
  kind: same, collab: same, source: same, support: same, grade: (v) => (v ? v.toUpperCase() : '-'), ageRating: same, genre: same, country: same,
  field: (key) => `H:${key}`,
  fieldValue: (key, raw) => (raw ? (key === 'grade' ? raw.toUpperCase() : raw) : '-'),
};

describe('열 설정', () => {
  it('기본 열: 기본 17개 + 숨기지 않은 사용자 정의 필드, 기본 표시 열', () => {
    expect(CORE_COLUMNS).toHaveLength(17);
    expect(columnKeys(FIELDS)).toEqual([...CORE_COLUMNS, 'custom:fld-001', 'custom:fld-002']);
    const cols = defaultColumns(FIELDS);
    expect(cols.filter((c) => c.visible).map((c) => c.key)).toEqual([
      'title', 'partner', 'owner', 'grade', 'date', 'dday', 'source', 'collab', 'supports', 'custom:fld-001', 'custom:fld-002',
    ]);
    expect(cols.find((c) => c.key === 'title')?.width).toBe(220);
    // 동작 변경(검토 6b): 열마다 기본 폭. 담당·파트너 170, 등급 100, D-day 100, 나머지 140(모두 이 데모에서 정한 값)
    expect(cols.find((c) => c.key === 'owner')?.width).toBe(170);
    expect(cols.find((c) => c.key === 'partner')?.width).toBe(170);
    expect(cols.find((c) => c.key === 'grade')?.width).toBe(100);
    expect(cols.find((c) => c.key === 'dday')?.width).toBe(100);
    expect(cols.find((c) => c.key === 'date')?.width).toBe(140);
  });
  it('저장 값 고치기: 모르는 열·중복 빼기, 순서 유지, 빠진 열 뒤에 붙이기, 제목 늘 보임, 폭 자르기', () => {
    const saved = [
      { key: 'owner', visible: true, width: 9999 },
      { key: 'nope', visible: true, width: 100 },
      { key: 'title', visible: false, width: 10 },
      { key: 'owner', visible: false, width: 100 },
      { key: 'custom:fld-003', visible: true, width: 100 },
    ];
    const cols = sanitizeColumns(saved, FIELDS);
    expect(cols.slice(0, 2)).toEqual([
      { key: 'owner', visible: true, width: MAX_WIDTH },
      { key: 'title', visible: true, width: MIN_WIDTH },
    ]);
    expect(cols.map((c) => c.key).sort()).toEqual(columnKeys(FIELDS).sort());
    expect(sanitizeColumns('broken', FIELDS)).toEqual(defaultColumns(FIELDS));
    expect(sanitizeColumns(null, [])).toEqual(defaultColumns([]));
  });
  it('옮기기·켜고 끄기·폭', () => {
    const cols = defaultColumns([]);
    expect(moveColumn(cols, 'title', -1)).toBe(cols);
    expect(moveColumn(cols, 'title', 1).slice(0, 2).map((c) => c.key)).toEqual(['kind', 'title']);
    expect(toggleColumn(cols, 'title')).toEqual(cols);
    expect(toggleColumn(cols, 'kind').find((c) => c.key === 'kind')?.visible).toBe(true);
    expect(resizeColumn(cols, 'kind', 10).find((c) => c.key === 'kind')?.width).toBe(MIN_WIDTH);
    expect(resizeColumn(cols, 'kind', 203.6).find((c) => c.key === 'kind')?.width).toBe(204);
  });
});

describe('정렬', () => {
  const a = makeCard({ id: 'card-001', date: '2026-07-10', grade: 'c', custom: { 'fld-002': '900' } });
  const b = makeCard({ id: 'card-002', date: '2026-07-01', grade: 's', custom: { 'fld-002': '1200' } });
  const c = makeCard({ id: 'card-003', date: '', grade: '', custom: {} });
  const ids = (list: { id: string }[]) => list.map((x) => x.id);
  it('정렬이 없으면 날짜 순(미정은 맨 뒤)', () => {
    expect(ids(sortCards([a, b, c], null, TODAY, FIELDS))).toEqual(['card-002', 'card-001', 'card-003']);
  });
  it('빈 값은 방향과 상관없이 맨 뒤, 등급은 S 가 먼저, 숫자 필드는 숫자로', () => {
    expect(ids(sortCards([c, a, b], { key: 'dday', dir: 'desc' }, TODAY, FIELDS))).toEqual(['card-001', 'card-002', 'card-003']);
    expect(ids(sortCards([c, a, b], { key: 'grade', dir: 'asc' }, TODAY, FIELDS))).toEqual(['card-002', 'card-001', 'card-003']);
    expect(ids(sortCards([c, a, b], { key: 'custom:fld-002', dir: 'asc' }, TODAY, FIELDS))).toEqual(['card-001', 'card-002', 'card-003']);
    expect(ids(sortCards([c, a, b], { key: 'title', dir: 'asc' }, TODAY, FIELDS))).toEqual(['card-002', 'card-001', 'card-003']);
  });
});

describe('거르기', () => {
  const cards = [
    makeCard({ id: 'card-001', title: 'Project Tide 01', aliases: ['Tide Alt 09'], date: '2026-07-05', supports: ['banner'], owner: 'Demo Manager A' }),
    makeCard({ id: 'card-002', title: 'Project Echo 02', partner: 'Studio Fern-02', productId: 'pid-2222', date: '', supports: [], owner: '' }),
  ];
  const pass = (f: Partial<ListFilters>) => cards.filter((c) => matchesFilters(c, { ...NO_FILTERS, ...f })).map((c) => c.id);
  it('통합 검색: 제목·별칭·파트너·상품 ID·담당·메모, 대소문자 무시', () => {
    expect(pass({ search: 'tide alt' })).toEqual(['card-001']);
    expect(pass({ search: 'FERN' })).toEqual(['card-002']);
    expect(pass({ search: 'pid-2222' })).toEqual(['card-002']);
    expect(pass({ search: '  ' })).toEqual(['card-001', 'card-002']);
  });
  it('기간은 날짜 미정을 빼고, 값 필터는 빈 값 토큰과 지원 항목 여러 개를 다룬다', () => {
    expect(pass({ period: { from: '2026-07-01', to: '2026-07-31' } })).toEqual(['card-001']);
    expect(pass({ values: { owner: [EMPTY] } })).toEqual(['card-002']);
    expect(pass({ values: { supports: ['banner', 'coupon'] } })).toEqual(['card-001']);
    expect(pass({ values: { supports: [] } })).toEqual(['card-001', 'card-002']);
    expect(activeFilterCount({ search: 'x', period: null, values: { owner: [EMPTY], grade: [] } })).toBe(2);
  });
  it('값 목록: 이름표 순, 빈 값은 맨 뒤', () => {
    expect(valueOptions(cards, 'owner', L, '(빈 값)')).toEqual([
      { value: 'Demo Manager A', label: 'Demo Manager A' },
      { value: EMPTY, label: '(빈 값)' },
    ]);
    expect(valueOptions(cards, 'grade', L, '(빈 값)')).toEqual([{ value: 'b', label: 'B' }]);
  });
});

describe('기간 프리셋·CSV', () => {
  it('프리셋 범위와 선택 가능 범위', () => {
    const p = Object.fromEntries(periodPresets(TODAY, (k) => k).map((x) => [x.key, x.range]));
    expect(p).toEqual({
      past30: { from: '2026-05-31', to: '2026-06-30' },
      next30: { from: '2026-06-30', to: '2026-07-30' },
      next90: { from: '2026-06-30', to: '2026-09-28' },
      thisYear: { from: '2026-01-01', to: '2026-12-31' },
      nextYear: { from: '2027-01-01', to: '2027-12-31' },
    });
    expect(periodBounds(TODAY)).toEqual({ min: '2025-01-01', max: '2027-12-31' });
  });
  it('CSV: 열 이름표, D-day 글자, 빈 값은 빈 칸, 수식 시작 글자는 막는다', () => {
    const card = makeCard({ title: '=SUM(A1)', date: '2026-07-05', owner: '', supports: ['banner', 'coupon'] });
    const csv = toCsv([card], csvColumns(['title', 'dday', 'owner', 'supports'], FIELDS, TODAY, L));
    expect(csv.split('\r\n')[0]).toContain('H:title,H:dday,H:owner,H:supports');
    expect(csv).toContain(`'=SUM(A1),D-5,,"banner, coupon"`);
  });
});

describe('리뷰 보강: 정렬·거르기 경계', () => {
  const ids = (list: { id: string }[]) => list.map((x) => x.id);
  it('등급 내림차순에서도 빈 등급은 맨 뒤, 글자 정렬은 대소문자를 무시한다(같으면 날짜·id 순)', () => {
    const a = makeCard({ id: 'card-001', grade: 'c' });
    const b = makeCard({ id: 'card-002', grade: 's' });
    const c = makeCard({ id: 'card-003', grade: '' });
    expect(ids(sortCards([c, b, a], { key: 'grade', dir: 'desc' }, TODAY, FIELDS))).toEqual(['card-001', 'card-002', 'card-003']);
    const upper = makeCard({ id: 'card-001', title: 'Alpha' });
    const lower = makeCard({ id: 'card-002', title: 'alpha' });
    expect(ids(sortCards([lower, upper], { key: 'title', dir: 'asc' }, TODAY, FIELDS))).toEqual(['card-001', 'card-002']);
    expect(ids(sortCards([lower, upper], { key: 'title', dir: 'desc' }, TODAY, FIELDS))).toEqual(['card-001', 'card-002']);
  });
  it('맨 끝 열을 더 뒤로 옮기면 그대로다', () => {
    const cols = defaultColumns([]);
    expect(moveColumn(cols, cols[cols.length - 1].key, 1)).toBe(cols);
  });
  it('기간은 시작일·끝일을 포함하고 그 밖은 뺀다', () => {
    const card = makeCard({ id: 'card-001', date: '2026-07-05' });
    const hit = (from: string, to: string) => matchesFilters(card, { ...NO_FILTERS, period: { from, to } });
    expect(hit('2026-07-05', '2026-07-05')).toBe(true);
    expect(hit('2026-07-06', '2026-07-31')).toBe(false);
    expect(hit('2026-07-01', '2026-07-04')).toBe(false);
  });
  it('통합 검색은 담당과 메모도 본다', () => {
    const card = makeCard({ id: 'card-001', owner: 'Demo Manager A', note: 'Weekly sync memo' });
    const hit = (search: string) => matchesFilters(card, { ...NO_FILTERS, search });
    expect(hit('manager a')).toBe(true);
    expect(hit('SYNC MEMO')).toBe(true);
    expect(hit('nothing here')).toBe(false);
  });
  it('지원 항목이 없는 카드는 빈 값 토큰으로 거른다', () => {
    const none = makeCard({ id: 'card-001', supports: [] });
    const some = makeCard({ id: 'card-002', supports: ['banner'] });
    expect([none, some].filter((c) => matchesFilters(c, { ...NO_FILTERS, values: { supports: [EMPTY] } })).map((c) => c.id)).toEqual(['card-001']);
  });
  it('값 목록은 카드 순서가 아니라 이름표 순이다', () => {
    const cards = [makeCard({ id: 'card-001', owner: 'Zed Owner' }), makeCard({ id: 'card-002', owner: 'Amy Owner' })];
    expect(valueOptions(cards, 'owner', L, '(빈 값)').map((o) => o.value)).toEqual(['Amy Owner', 'Zed Owner']);
  });
  it('공백뿐인 검색은 적용 중인 조건으로 세지 않는다', () => {
    expect(activeFilterCount({ search: '   ', period: null, values: {} })).toBe(0);
  });
  it('값 체크 필터를 여는 열: 기본 목록과 선택형 사용자 정의 필드만', () => {
    expect(isFilterable('owner', FIELDS)).toBe(true);
    expect(isFilterable('title', FIELDS)).toBe(false);
    expect(isFilterable('custom:fld-001', FIELDS)).toBe(true);
    expect(isFilterable('custom:fld-002', FIELDS)).toBe(false);
    expect(isFilterable('custom:fld-999', FIELDS)).toBe(false);
  });
});

describe('sanitizeFilters', () => {
  it('없어졌거나 숨겼거나 선택형이 아닌 사용자 정의 필드의 값 필터를 빼고, 선택형은 지금 선택지와 빈 값만 남긴다', () => {
    const filters: ListFilters = {
      search: 'tide',
      period: { from: '2026-07-01', to: '2026-07-31' },
      values: {
        owner: ['Demo Manager A'],
        grade: [],
        'custom:fld-001': ['Mobile', 'Tablet', EMPTY],
        'custom:fld-002': ['1200'],
        'custom:fld-003': ['x'],
        'custom:fld-999': ['PC'],
      },
    };
    expect(sanitizeFilters(filters, FIELDS)).toEqual({
      search: 'tide',
      period: { from: '2026-07-01', to: '2026-07-31' },
      values: { owner: ['Demo Manager A'], grade: [], 'custom:fld-001': ['Mobile', EMPTY] },
    });
    const gone: ListFilters = { ...NO_FILTERS, values: { 'custom:fld-001': ['Tablet'] } };
    expect(sanitizeFilters(gone, FIELDS)).toEqual(NO_FILTERS);
    expect(filters.values['custom:fld-001']).toEqual(['Mobile', 'Tablet', EMPTY]);
  });
});
