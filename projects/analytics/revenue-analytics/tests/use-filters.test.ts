import { describe, expect, it } from 'vitest';
import { dimIndex } from '../aggregate';
import { emptySelection, isIsoDate, maxDate } from '../domain';
import { ANALYSIS_TABS, buildAnalysis, contentOptionsFor, defaultView, RESET_VIEW, sanitize, TABS, VIEW_SCHEMA } from '../src/useFilters';
import { contextFor, validateCsv } from '../validate';
import { CATALOG, CSV_HEADER, row } from './helpers';

const ROWS = [row('2026-05-31', 'ttl-001', 'ch-dom', 40), row('2026-06-01', 'ttl-001', 'ch-dom', 100), row('2026-06-02', 'ttl-002', 'ch-intl', 60)];

describe('주소 스키마', () => {
  it('탭 9개, 분석 탭 7개, 기본값', () => {
    expect(TABS).toHaveLength(9);
    expect(ANALYSIS_TABS).toEqual(['overview', 'partners', 'geo', 'payments', 'daily', 'new-content', 'campaigns']);
    expect(defaultView()).toEqual({ tab: 'overview', range: '1m', from: '', to: '', unit: 'day', basis: 'partner', ...emptySelection() });
  });
  it('잘못된 값은 기본값, 목록은 형식이 맞는 값만', () => {
    expect(VIEW_SCHEMA.tab.parse('nope')).toBe('overview');
    expect(VIEW_SCHEMA.unit.parse('month')).toBe('month');
    expect(VIEW_SCHEMA.partners.parse('ptn-001,<x>,ptn-001')).toEqual(['ptn-001']);
    expect(VIEW_SCHEMA.from.parse('2026-02-30')).toBe('');
  });
  it('초기화는 탭·기준(basis)을 건드리지 않는다', () => {
    expect('tab' in RESET_VIEW).toBe(false);
    expect('basis' in RESET_VIEW).toBe(false);
    expect({ ...defaultView(), tab: 'geo', unit: 'year', channels: ['ch-dom'], ...RESET_VIEW }).toEqual({ ...defaultView(), tab: 'geo' });
  });
});

describe('조건 정리', () => {
  it('카탈로그에 없는 id 는 버린다', () => {
    expect(sanitize({ ...defaultView(), partners: ['ptn-001', 'ptn-999'], channels: ['ch-xx'], genres: ['Game'] }, CATALOG)).toEqual({
      ...emptySelection(), partners: ['ptn-001'], genres: ['Game'],
    });
  });
  it('콘텐츠 선택지는 다른 콘텐츠 단위 조건으로 좁힌다', () => {
    const idx = dimIndex(CATALOG);
    expect(contentOptionsFor(CATALOG, { ...emptySelection(), partners: ['ptn-002'] }, idx).map((c) => c.id)).toEqual(['ttl-002']);
    expect(contentOptionsFor(CATALOG, { ...emptySelection(), contents: ['ttl-001'] }, idx).map((c) => c.id)).toEqual(['ttl-001', 'ttl-002']);
  });
});

describe('buildAnalysis', () => {
  it('기간·조건을 적용한 행, KPI, 직전 같은 기간 합계', () => {
    const a = buildAnalysis(ROWS, CATALOG, { ...defaultView(), range: 'custom', from: '2026-06-01', to: '2026-06-02', channels: ['ch-dom'] }, '2026-06-30');
    expect(a.range).toEqual({ from: '2026-06-01', to: '2026-06-02' });
    expect(a.selected.map((r) => r.amount)).toEqual([40, 100]);
    expect(a.rows.map((r) => r.amount)).toEqual([100]);
    expect(a.kpis.total).toBe(100);
    expect(a.prevTotal).toBe(40);
    expect(a.unit).toBe('day');
    expect(a.allowed).toBeNull();
  });
});

describe('기준일 경로', () => {
  it('기준일은 검증을 통과해 저장된 행의 마지막 날짜뿐이라 항상 유효한 날짜(주소에서 오지 않는다)', () => {
    const { rows } = validateCsv(
      [CSV_HEADER, '2030-01-01,ttl-001,ch-dom,pm-card,1,1,1,0', '2026-02-30,ttl-001,ch-dom,pm-card,1,1,1,0', '2026-06-21,ttl-001,ch-dom,pm-card,1,1,1,0', 'bad,ttl-001,ch-dom,pm-card,1,1,1,0'].join('\r\n'),
      contextFor(CATALOG, new Set()),
    );
    const asOf = maxDate(rows);
    expect(asOf).toBe('2026-06-21');
    expect(isIsoDate(asOf as string)).toBe(true);
    expect(maxDate([])).toBeNull();
    expect(VIEW_SCHEMA.from.parse('2026-02-30')).toBe('');
    expect(VIEW_SCHEMA.to.parse('garbage')).toBe('');
  });
});
