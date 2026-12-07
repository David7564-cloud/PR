import { addDays, daysBetween } from '@synthetic/world';
import { prevMonth } from './analytics';
import { DEFAULT_RANGE, DIMENSIONS, isIsoDate, type Catalog, type Dimension, type FactRow, type Preset, type RangeKey, type Selection, type Unit } from './domain';

export interface Range { from: string; to: string }

const BACK: Record<Exclude<Preset, 'ytd'>, number> = { '1d': 0, '1w': 6, '1m': 29, '1y': 364 };

/** 프리셋 기간. 끝 = 기준일, 시작은 데이터 시작일보다 앞서지 않되 기준일을 넘지도 않는다. 올해(ytd)는 1월 1일부터. 기준일이 유효한 날짜가 아니면 RangeError. */
export function presetRange(preset: Preset, asOf: string, dataStart: string): Range {
  if (!isIsoDate(asOf)) throw new RangeError(`기준일이 유효한 날짜가 아닙니다: ${asOf}`);
  const from = preset === 'ytd' ? `${asOf.slice(0, 4)}-01-01` : addDays(asOf, -BACK[preset]);
  // 기준일이 데이터 시작일보다 앞서면 시작도 기준일을 넘지 않게 자른다
  return { from: from < dataStart ? (dataStart > asOf ? asOf : dataStart) : from, to: asOf };
}

/** 주소의 기간 키·날짜 → 실제 기간. custom 인데 날짜가 비었거나 잘못되면 기본 프리셋. 데이터 범위로 자르고, 순서가 바뀌면 맞바꾼다. */
export function resolveRange(key: RangeKey, from: string, to: string, asOf: string, dataStart: string): Range {
  if (key !== 'custom') return presetRange(key, asOf, dataStart);
  if (!isIsoDate(from) || !isIsoDate(to)) return presetRange(DEFAULT_RANGE, asOf, dataStart);
  const clamp = (d: string) => (d < dataStart ? dataStart : d > asOf ? asOf : d);
  const a = clamp(from);
  const b = clamp(to);
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** 콘텐츠 id → 파트너 id·장르·국가·담당자 id. */
export interface DimIndex {
  partner: ReadonlyMap<string, string>;
  genre: ReadonlyMap<string, string>;
  country: ReadonlyMap<string, string>;
  manager: ReadonlyMap<string, string>;
}

export function dimIndex(catalog: Catalog): DimIndex {
  const partners = new Map(catalog.partners.map((p) => [p.id, p]));
  const partner = new Map<string, string>();
  const genre = new Map<string, string>();
  const country = new Map<string, string>();
  const manager = new Map<string, string>();
  for (const c of catalog.contents) {
    partner.set(c.id, c.partnerId);
    genre.set(c.id, c.type);
    const p = partners.get(c.partnerId);
    if (p) {
      country.set(c.id, p.country);
      manager.set(c.id, p.manager);
    }
  }
  return { partner, genre, country, manager };
}

/** 행이 그 차원에서 속한 값. 모르면 빈 문자열. */
export function keyOfDimension(r: { contentId: string; channelId: string }, dim: Dimension, idx: DimIndex): string {
  switch (dim) {
    case 'partners': return idx.partner.get(r.contentId) ?? '';
    case 'contents': return r.contentId;
    case 'genres': return idx.genre.get(r.contentId) ?? '';
    case 'countries': return idx.country.get(r.contentId) ?? '';
    case 'channels': return r.channelId;
    case 'managers': return idx.manager.get(r.contentId) ?? '';
  }
}

const CONTENT_DIMS = DIMENSIONS.filter((d) => d !== 'channels');

/** 채널을 뺀 조건을 모두 만족하는 콘텐츠 id. 그런 조건이 하나도 없으면 null(전체). */
export function allowedContents(catalog: Catalog, sel: Selection, idx: DimIndex): Set<string> | null {
  const active = CONTENT_DIMS.filter((d) => sel[d].length > 0).map((d) => [d, new Set(sel[d])] as const);
  if (active.length === 0) return null;
  return new Set(catalog.contents.filter((c) => active.every(([d, values]) => values.has(keyOfDimension({ contentId: c.id, channelId: '' }, d, idx)))).map((c) => c.id));
}

/** 허용 콘텐츠(null = 전체)와 채널(빈 목록 = 전체)로 거른 행. 거를 것이 없으면 받은 배열을 그대로 돌려준다. */
export function selectRows(rows: readonly FactRow[], allowed: ReadonlySet<string> | null, channels: readonly string[]): readonly FactRow[] {
  const ch = channels.length > 0 ? new Set(channels) : null;
  if (!allowed && !ch) return rows;
  return rows.filter((r) => (!allowed || allowed.has(r.contentId)) && (!ch || ch.has(r.channelId)));
}

/** 값을 2개 이상 고른 첫 차원. 추이 차트를 그 차원의 여러 선으로 나눌 때 쓴다. */
export function splitDimension(sel: Selection): Dimension | null {
  return DIMENSIONS.find((d) => sel[d].length >= 2) ?? null;
}

/** 묶음 키: day = YYYY-MM-DD, month = YYYY-MM, quarter = "YYYY Qn", year = YYYY. */
export function bucketKey(date: string, unit: Unit): string {
  switch (unit) {
    case 'day': return date;
    case 'month': return date.slice(0, 7);
    case 'quarter': return `${date.slice(0, 4)} Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;
    case 'year': return date.slice(0, 4);
  }
}

/** 화면 라벨: 하루는 MM-DD, 나머지는 키 그대로. */
export const bucketLabel = (key: string, unit: Unit): string => (unit === 'day' ? key.slice(5) : key);

export function prevBucketKey(key: string, unit: Unit): string {
  switch (unit) {
    case 'day': return addDays(key, -1);
    case 'month': return prevMonth(key);
    case 'quarter': {
      const y = Number(key.slice(0, 4));
      const q = Number(key.slice(6));
      return q === 1 ? `${y - 1} Q4` : `${y} Q${q - 1}`;
    }
    case 'year': return String(Number(key) - 1);
  }
}

/** from~to 의 묶음 키(빈 묶음 포함, 시간순). */
export function bucketKeys(from: string, to: string, unit: Unit): string[] {
  const keys: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const k = bucketKey(d, unit);
    if (keys[keys.length - 1] !== k) keys.push(k);
  }
  return keys;
}

export interface Bucket { key: string; label: string; amount: number; buyers: number; units: number; cancel: number; days: number }

/**
 * 기간 [from, to] 의 행을 묶음별로 더한다. days = 그 묶음에서 기간 안에 든 날 수(양 끝 묶음은 잘릴 수 있다).
 * 구매자 수는 행의 합이다(같은 구매자가 여러 행에 있으면 여러 번 센다).
 */
export function aggregate(rows: readonly FactRow[], from: string, to: string, unit: Unit): Bucket[] {
  const keys = bucketKeys(from, to, unit);
  const map = new Map(keys.map((k) => [k, { key: k, label: bucketLabel(k, unit), amount: 0, buyers: 0, units: 0, cancel: 0, days: 0 }]));
  for (let d = from; d <= to; d = addDays(d, 1)) map.get(bucketKey(d, unit))!.days += 1;
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    const b = map.get(bucketKey(r.date, unit))!;
    b.amount += r.amount;
    b.buyers += r.buyers;
    b.units += r.units;
    b.cancel += r.cancelAmount;
  }
  return keys.map((k) => map.get(k)!);
}

/** 각 묶음의 바로 앞 묶음 금액. 기간 밖 행도 센다(첫 묶음의 앞 묶음). 앞 묶음은 잘리지 않은 전체다. */
export function previousAmounts(rows: readonly FactRow[], buckets: readonly Bucket[], unit: Unit): number[] {
  const wanted = new Set(buckets.map((b) => prevBucketKey(b.key, unit)));
  const sums = new Map<string, number>();
  for (const r of rows) {
    const k = bucketKey(r.date, unit);
    if (wanted.has(k)) sums.set(k, (sums.get(k) ?? 0) + r.amount);
  }
  return buckets.map((b) => sums.get(prevBucketKey(b.key, unit)) ?? 0);
}

/** 키별 합(기본은 금액). */
export function sumBy(rows: readonly FactRow[], keyOf: (r: FactRow) => string, value: (r: FactRow) => number = (r) => r.amount): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(keyOf(r), (out.get(keyOf(r)) ?? 0) + value(r));
  return out;
}

export interface TopItem { contentId: string; amount: number }

/** 받은 행의 금액 상위 n 콘텐츠. 금액 내림차순, 같으면 id 순. 0 은 뺀다. */
export function topContents(rows: readonly FactRow[], n = 10): TopItem[] {
  return [...sumBy(rows, (r) => r.contentId)]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([contentId, amount]) => ({ contentId, amount }));
}

export interface Series { key: string; values: number[] }

/** 묶음 × 차원 값별 금액. values 는 bucketKeys(from, to, unit) 순서, 결과는 keys 순서. */
export function aggregateBy(rows: readonly FactRow[], from: string, to: string, unit: Unit, dim: Dimension, keys: readonly string[], idx: DimIndex): Series[] {
  const bk = bucketKeys(from, to, unit);
  const pos = new Map(bk.map((k, i) => [k, i]));
  const out = new Map(keys.map((k) => [k, Array.from({ length: bk.length }, () => 0)]));
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    const list = out.get(keyOfDimension(r, dim, idx));
    if (list) list[pos.get(bucketKey(r.date, unit))!] += r.amount;
  }
  return keys.map((k) => ({ key: k, values: out.get(k)! }));
}

export interface Kpis {
  total: number;
  days: number;
  dailyAvg: number;
  peak: { date: string; amount: number } | null;
  buyers: number;
  arppu: number | null;
}

/** 기간 KPI. 총액 = 결제 금액(취소 차감 전), 일평균 = 총액 ÷ 기간 일수(기간이 거꾸로면 0), 최고 거래일은 같은 금액이면 이른 날, ARPPU = 총액 ÷ 구매자 수. */
export function computeKpis(rows: readonly FactRow[], from: string, to: string): Kpis {
  const byDay = new Map<string, number>();
  let total = 0;
  let buyers = 0;
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    total += r.amount;
    buyers += r.buyers;
    byDay.set(r.date, (byDay.get(r.date) ?? 0) + r.amount);
  }
  let peak: Kpis['peak'] = null;
  for (const [date, amount] of [...byDay].sort((a, b) => a[0].localeCompare(b[0]))) if (!peak || amount > peak.amount) peak = { date, amount };
  const days = daysBetween(from, to) + 1;
  return { total, days, dailyAvg: days > 0 ? total / days : 0, peak, buyers, arppu: buyers > 0 ? total / buyers : null };
}
