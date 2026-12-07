import { useMemo } from 'react';
import { dateCodec, enumCodec, listCodec, useQueryState, type QuerySchema } from '@shared/demo-kit/useQueryState';
import { allowedContents, computeKpis, dimIndex, resolveRange, selectRows, type DimIndex, type Kpis, type Range } from '../aggregate';
import { previousRange } from '../compare';
import {
  DEFAULT_RANGE, DIMENSIONS, RANGE_KEYS, UNITS,
  type Catalog, type Content, type DatasetView, type Dimension, type FactRow, type RangeKey, type Selection, type Unit,
} from '../domain';

/** 탭 순서. 앞 7개는 필터 바·KPI 를 쓰는 분석 탭이다. */
export const TABS = ['overview', 'partners', 'geo', 'payments', 'daily', 'new-content', 'campaigns', 'pipeline', 'report'] as const;
export type Tab = (typeof TABS)[number];
export const ANALYSIS_TABS: readonly Tab[] = TABS.slice(0, 7);
/** 파트너·콘텐츠 탭의 기준 */
export const BASES = ['partner', 'content'] as const;
export type Basis = (typeof BASES)[number];

export interface ViewState extends Selection {
  tab: Tab;
  range: RangeKey;
  /** range 가 custom 일 때만 쓴다 */
  from: string;
  to: string;
  unit: Unit;
  basis: Basis;
}

export const VIEW_SCHEMA: QuerySchema<ViewState> = {
  tab: enumCodec(TABS, 'overview'),
  range: enumCodec(RANGE_KEYS, DEFAULT_RANGE),
  from: dateCodec,
  to: dateCodec,
  unit: enumCodec(UNITS, 'day'),
  basis: enumCodec(BASES, 'partner'),
  partners: listCodec(),
  contents: listCodec(),
  genres: listCodec(),
  countries: listCodec(),
  channels: listCodec(),
  managers: listCodec(),
};

/** 주소에 아무 값도 없을 때의 상태. */
export const defaultView = (): ViewState =>
  Object.fromEntries((Object.keys(VIEW_SCHEMA) as (keyof ViewState)[]).map((k) => [k, VIEW_SCHEMA[k].parse(null)])) as unknown as ViewState;

/** "조건 초기화": 기간·단위·차원 선택을 기본으로. 탭과 파트너·콘텐츠 기준은 그대로 둔다. */
export const RESET_VIEW: Partial<ViewState> = { range: DEFAULT_RANGE, from: '', to: '', unit: 'day', partners: [], contents: [], genres: [], countries: [], channels: [], managers: [] };

export function useViewState(): [ViewState, (patch: Partial<ViewState>) => void] {
  return useQueryState(VIEW_SCHEMA);
}

/** 차원별로 카탈로그에 있는 값만 남긴 선택. */
export function sanitize(view: Selection, catalog: Catalog): Selection {
  const known: Record<Dimension, Set<string>> = {
    partners: new Set(catalog.partners.map((p) => p.id)),
    contents: new Set(catalog.contents.map((c) => c.id)),
    genres: new Set(catalog.contents.map((c) => c.type)),
    countries: new Set(catalog.partners.map((p) => p.country)),
    channels: new Set(catalog.channels.map((c) => c.id)),
    managers: new Set(catalog.managers.map((m) => m.id)),
  };
  return Object.fromEntries(DIMENSIONS.map((d) => [d, view[d].filter((v) => known[d].has(v))])) as Selection;
}

/** 콘텐츠 선택지: 콘텐츠 자신을 뺀 콘텐츠 단위 조건(파트너·장르·국가·담당자)을 만족하는 콘텐츠. */
export function contentOptionsFor(catalog: Catalog, sel: Selection, idx: DimIndex): Content[] {
  const allowed = allowedContents(catalog, { ...sel, contents: [] }, idx);
  return catalog.contents.filter((c) => !allowed || allowed.has(c.id));
}

export interface Analysis {
  range: Range;
  unit: Unit;
  selection: Selection;
  idx: DimIndex;
  /** 콘텐츠 단위 조건을 만족하는 콘텐츠(null = 전체) */
  allowed: Set<string> | null;
  /** 조건(기간 제외)을 적용한 모든 날짜의 행: 직전 묶음·최근 3개월·연도 비교·순위 변동에 쓴다 */
  selected: readonly FactRow[];
  /** selected 중 기간 안 행 */
  rows: readonly FactRow[];
  kpis: Kpis;
  /** 직전 같은 길이 기간의 총액 */
  prevTotal: number;
}

export function buildAnalysis(all: readonly FactRow[], catalog: Catalog, view: ViewState, asOf: string): Analysis {
  const idx = dimIndex(catalog);
  const selection = sanitize(view, catalog);
  const range = resolveRange(view.range, view.from, view.to, asOf, catalog.dataStart);
  const allowed = allowedContents(catalog, selection, idx);
  const selected = selectRows(all, allowed, selection.channels);
  const rows = selected.filter((r) => r.date >= range.from && r.date <= range.to);
  const prev = previousRange(range);
  const prevTotal = selected.reduce((s, r) => (r.date >= prev.from && r.date <= prev.to ? s + r.amount : s), 0);
  return { range, unit: view.unit, selection, idx, allowed, selected, rows, kpis: computeKpis(rows, range.from, range.to), prevTotal };
}

/** buildAnalysis 가 쓰는 주소 값(기간·단위·차원 선택)만 이은 키. 탭·파트너/콘텐츠 기준은 넣지 않는다. */
export function analysisKey(view: ViewState): string {
  return JSON.stringify([view.range, view.from, view.to, view.unit, ...DIMENSIONS.map((d) => view[d])]);
}

/**
 * 데이터가 있고 기준일이 있을 때만 분석 묶음을 만든다. 메모는 analysisKey 로 묶어
 * 탭이나 기준만 바뀌면 다시 계산하지 않고 같은 객체를 돌려준다(buildAnalysis 는 키에 든 값만 읽는다).
 */
export function useAnalysis(data: DatasetView | undefined, view: ViewState): Analysis | null {
  const key = analysisKey(view);
  // 다시 계산할 때(키가 바뀐 렌더)의 view 를 쓰므로 키에 없는 값(탭·기준)이 낡아도 결과는 같다.
  return useMemo(() => (data && data.asOf ? buildAnalysis(data.rows, data.catalog, view, data.asOf) : null), [data, key]);
}
