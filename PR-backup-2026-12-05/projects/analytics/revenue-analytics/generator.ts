import { toCsv, type CsvColumn } from '@shared/demo-kit/csv';
import type { ScenarioWorld } from '@synthetic/scenarios';
import { addDays } from '@synthetic/world';
import { isIsoDate, makeIngest, PENDING_DAYS, RA_ID, seriesKey, type Catalog, type RaState, type RawRecord, type SampleFile } from './domain';
import { contextFor, validateRecords } from './validate';

type PlainRecord = Omit<RawRecord, 'line' | 'columnsOk'>;

export function catalogFrom(world: ScenarioWorld): Catalog {
  const partnerName = new Map(world.partners.map((p) => [p.id, p.name]));
  return {
    channels: world.markets.map((m) => ({ id: m.id, name: m.name, isHome: m.isHome })),
    contents: world.titles.map((t) => ({ id: t.id, name: t.name, partner: partnerName.get(t.partnerId) ?? '', type: t.genre, releaseDate: t.releaseDate })),
    campaigns: world.campaigns.map((c) => ({ id: c.id, contentId: c.titleId, channelId: c.marketId, kind: c.kind, start: c.start, end: c.end })),
    dataStart: world.startDate,
    today: world.endDate,
  };
}

/** 처음 적재하는 마지막 날짜(끝 날짜 − PENDING_DAYS). */
export const initialTo = (world: ScenarioWorld): string => addDays(world.endDate, -PENDING_DAYS);
/** 샘플 CSV 가 담는 첫 날짜(끝 날짜까지 PENDING_DAYS 일). */
export const pendingFrom = (world: ScenarioWorld): string => addDays(world.endDate, -(PENDING_DAYS - 1));

const byRecord = (a: PlainRecord, b: PlainRecord) =>
  a.date.localeCompare(b.date) || a.contentId.localeCompare(b.contentId) || a.channelId.localeCompare(b.channelId);

/** 세계의 일별 지표를 원본 행(문자열)으로. 오류 시나리오의 NaN 금액은 'n/a' 가 된다. 안정 정렬이라 중복 행은 붙어 있다. */
function plainRecords(world: ScenarioWorld, from: string, to: string): PlainRecord[] {
  return world.metrics
    .filter((m) => m.date >= from && m.date <= to)
    .map((m) => ({
      date: m.date,
      contentId: m.titleId,
      channelId: m.marketId,
      amount: Number.isFinite(m.revenue) ? String(m.revenue) : 'n/a',
      units: String(m.downloads),
    }))
    .sort(byRecord);
}

const numbered = (list: readonly PlainRecord[]): RawRecord[] => list.map((r, i) => ({ line: i + 2, columnsOk: true, ...r }));

export function worldRecords(world: ScenarioWorld, from: string, to: string): RawRecord[] {
  return numbered(plainRecords(world, from, to));
}

/**
 * 샘플 CSV 의 행 = 아직 적재하지 않은 마지막 PENDING_DAYS 일.
 * 오류 시나리오는 시드와 무관하게 문제 행을 반드시 넣는다: 누락일 1곳(서로 다른 날짜가 3개 이상인 첫 시리즈의 두 번째 날짜 삭제),
 * 중복 행 1개, 형식 오류 3개(없는 날짜·모르는 채널·금액 형식).
 * 기준 행과 누락일 대상은 세계의 오류(금액 형식 오류 행)가 아니라 검증을 통과하는 행에서 고른다.
 */
export function sampleRecords(world: ScenarioWorld): RawRecord[] {
  const list = plainRecords(world, pendingFrom(world), world.endDate);
  if (world.scenario !== 'error' || list.length === 0) return numbered(list);
  const datesBySeries = new Map<string, string[]>();
  for (const r of list.filter(passes)) {
    const dates = datesBySeries.get(seriesKey(r)) ?? [];
    if (!dates.includes(r.date)) dates.push(r.date);
    datesBySeries.set(seriesKey(r), dates);
  }
  const target = [...datesBySeries.entries()].find(([, dates]) => dates.length >= 3);
  const kept = target ? list.filter((r) => !(seriesKey(r) === target[0] && r.date === target[1][1])) : list;
  const first = kept.find(passes) ?? kept[0];
  return numbered([
    ...kept,
    { ...first },
    { ...first, date: `${first.date.slice(0, 4)}-02-30` },
    { ...first, channelId: 'mkt-unknown' },
    { ...first, amount: 'n/a' },
  ]);
}

const INT_RE = /^\d{1,12}$/;
/** 세계에서 만든 행이 형식 검사를 통과하는지(콘텐츠·채널 id 는 세계 것이라 늘 알려져 있다). */
const passes = (r: PlainRecord): boolean => isIsoDate(r.date) && INT_RE.test(r.amount) && INT_RE.test(r.units);

export const SAMPLE_COLUMNS: CsvColumn<RawRecord>[] = [
  { header: 'date', value: (r) => r.date },
  { header: 'content_id', value: (r) => r.contentId },
  { header: 'channel_id', value: (r) => r.channelId },
  { header: 'amount', value: (r) => r.amount },
  { header: 'units', value: (r) => r.units },
];

export function sampleCsv(world: ScenarioWorld): SampleFile {
  return { fileName: `${RA_ID}-sample-seed-${world.seed}.csv`, csv: toCsv(sampleRecords(world), SAMPLE_COLUMNS) };
}

/** 시작일 ~ initialTo 를 검증기로 적재한 초기 상태. 오류 시나리오의 문제 행은 이 첫 적재 이력에 기록된다. */
export function initialState(world: ScenarioWorld, now: string): RaState {
  const records = worldRecords(world, world.startDate, initialTo(world));
  const { report, rows } = validateRecords(records, contextFor(catalogFrom(world), new Set()));
  const ingests = records.length === 0 ? [] : [makeIngest(1, now, 'initial', null, rows, report.counts)];
  return {
    seed: world.seed,
    scenario: world.scenario,
    today: world.endDate,
    rows,
    ingests,
    staged: null,
    seq: { upload: 0, ingest: ingests.length },
    firstLoadFailed: false,
    ingestCursor: records.length === 0 ? null : initialTo(world),
  };
}
