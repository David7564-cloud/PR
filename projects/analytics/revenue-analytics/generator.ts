import { toCsv, type CsvColumn } from '@shared/demo-kit/csv';
import { CHANNEL_IDS, PAYMENT_IDS, type RevenueWorld } from '@synthetic/revenue-world';
import { addDays } from '@synthetic/world';
import {
  isIsoDate, makeIngest, PENDING_DAYS, RA_ID, seriesKey, STATE_VERSION,
  type Catalog, type RaState, type RawRecord, type SampleFile,
} from './domain';
import { contextFor, validateRecords } from './validate';

type PlainRecord = Omit<RawRecord, 'line' | 'columnsOk'>;
/** 오류 시나리오 샘플에 넣는 모르는 채널 id */
export const UNKNOWN_CHANNEL = 'ch-unknown';

export function catalogFrom(world: RevenueWorld): Catalog {
  const partnerName = new Map(world.partners.map((p) => [p.id, p.name]));
  return {
    channels: CHANNEL_IDS.map((id) => ({ id, isHome: id === 'ch-dom' })),
    payments: PAYMENT_IDS.map((id) => ({ id })),
    managers: world.managers.map((m) => ({ id: m.id, name: m.name })),
    partners: world.partners.map((p) => ({ id: p.id, name: p.name, country: p.country, manager: p.managerId })),
    contents: world.contents.map((c) => ({ id: c.id, name: c.name, partner: partnerName.get(c.partnerId) ?? '', partnerId: c.partnerId, type: c.genre, releaseDate: c.releaseDate })),
    campaigns: world.campaigns.map((c) => ({ id: c.id, contentId: c.contentId, channelId: c.channelId, kind: c.kind, start: c.start, end: c.end })),
    dataStart: world.startDate,
    today: world.endDate,
  };
}

/** 처음 적재하는 마지막 날짜(끝 날짜 − PENDING_DAYS). */
export const initialTo = (world: RevenueWorld): string => addDays(world.endDate, -PENDING_DAYS);
/** 샘플 CSV 가 담는 첫 날짜(끝 날짜까지 PENDING_DAYS 일). */
export const pendingFrom = (world: RevenueWorld): string => addDays(world.endDate, -(PENDING_DAYS - 1));

const byRecord = (a: PlainRecord, b: PlainRecord) =>
  a.date.localeCompare(b.date) || a.contentId.localeCompare(b.contentId) || a.channelId.localeCompare(b.channelId) || a.paymentId.localeCompare(b.paymentId);

/** 세계의 행을 원본 행(문자열)으로. 오류 시나리오의 NaN 금액은 'n/a' 가 된다. 안정 정렬이라 중복 행은 붙어 있다. */
function plainRecords(world: RevenueWorld, from: string, to: string): PlainRecord[] {
  return world.facts
    .filter((f) => f.date >= from && f.date <= to)
    .map((f) => ({
      date: f.date,
      contentId: f.contentId,
      channelId: f.channelId,
      paymentId: f.paymentId,
      amount: Number.isFinite(f.amount) ? String(f.amount) : 'n/a',
      units: String(f.units),
      buyers: String(f.buyers),
      cancelAmount: String(f.cancelAmount),
    }))
    .sort(byRecord);
}

const numbered = (list: readonly PlainRecord[]): RawRecord[] => list.map((r, i) => ({ line: i + 2, columnsOk: true, ...r }));

export function worldRecords(world: RevenueWorld, from: string, to: string): RawRecord[] {
  return numbered(plainRecords(world, from, to));
}

const INT_RE = /^\d{1,12}$/;
/** 세계에서 만든 행이 형식 검사를 통과하는지(id 는 세계 것이라 늘 알려져 있다). */
const passes = (r: PlainRecord): boolean =>
  isIsoDate(r.date) && INT_RE.test(r.amount) && INT_RE.test(r.units) && INT_RE.test(r.buyers) && INT_RE.test(r.cancelAmount);

/**
 * 샘플 CSV 의 행 = 아직 적재하지 않은 마지막 PENDING_DAYS 일.
 * 오류 시나리오는 시드와 무관하게 문제 행을 반드시 넣는다: 누락일 1곳(서로 다른 날짜가 3개 이상인 첫 시리즈의 두 번째 날짜를 결제수단 모두 삭제),
 * 중복 행 1개, 형식 오류 3개(없는 날짜·모르는 채널·금액 형식). 기준 행과 누락일 대상은 검증을 통과하는 행에서 고른다.
 */
export function sampleRecords(world: RevenueWorld): RawRecord[] {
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
    { ...first, channelId: UNKNOWN_CHANNEL },
    { ...first, amount: 'n/a' },
  ]);
}

export const SAMPLE_COLUMNS: CsvColumn<RawRecord>[] = [
  { header: 'date', value: (r) => r.date },
  { header: 'content_id', value: (r) => r.contentId },
  { header: 'channel_id', value: (r) => r.channelId },
  { header: 'payment_id', value: (r) => r.paymentId },
  { header: 'amount', value: (r) => r.amount },
  { header: 'units', value: (r) => r.units },
  { header: 'buyers', value: (r) => r.buyers },
  { header: 'cancel_amount', value: (r) => r.cancelAmount },
];

export function sampleCsv(world: RevenueWorld): SampleFile {
  return { fileName: `${RA_ID}-sample-seed-${world.seed}.csv`, csv: toCsv(sampleRecords(world), SAMPLE_COLUMNS) };
}

/** 시작일 ~ initialTo 를 검증기로 적재한 초기 상태. 오류 시나리오의 문제 행은 이 첫 적재 이력에 기록된다. */
export function initialState(world: RevenueWorld, now: string): RaState {
  const records = worldRecords(world, world.startDate, initialTo(world));
  const { report, rows } = validateRecords(records, contextFor(catalogFrom(world), new Set()));
  const ingests = records.length === 0 ? [] : [makeIngest(1, now, 'initial', null, rows, report.counts)];
  return {
    seed: world.seed,
    scenario: world.scenario,
    version: STATE_VERSION,
    today: world.endDate,
    rows,
    ingests,
    staged: null,
    seq: { upload: 0, ingest: ingests.length },
    firstLoadFailed: false,
    ingestCursor: records.length === 0 ? null : initialTo(world),
  };
}
