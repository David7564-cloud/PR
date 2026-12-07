import { describe, expect, it } from 'vitest';
import { findExact, findTerms, loadDenylist } from '@security/scanner/denylist';
import { PAYMENT_IDS, revenueWorld } from '@synthetic/revenue-world';
import type { Scenario } from '@synthetic/scenarios';
import { readRecords } from '../csv-parse';
import { qualityIssues, STATE_VERSION } from '../domain';
import { catalogFrom, initialState, initialTo, pendingFrom, sampleCsv, sampleRecords, UNKNOWN_CHANNEL, worldRecords } from '../generator';
import { contextFor, keysOf, validateCsv, validateRecords } from '../validate';

const NOW = '2026-07-01T09:00:00.000Z';
const cache = new Map<string, ReturnType<typeof revenueWorld>>();
/** 730일 세계는 만드는 데 시간이 들어 테스트 안에서 재사용한다. */
const world = (seed = 42, scenario: Scenario = 'normal') => {
  const key = `${seed}:${scenario}`;
  if (!cache.has(key)) cache.set(key, revenueWorld(seed, scenario));
  return cache.get(key)!;
};
const sampleReport = (seed: number, scenario: Scenario) => {
  const w = world(seed, scenario);
  return validateRecords(sampleRecords(w), contextFor(catalogFrom(w), keysOf(initialState(w, NOW).rows))).report;
};

describe('catalogFrom·worldRecords', () => {
  it('채널 2개(국내가 우리 채널), 결제수단 4종, 파트너는 국가·담당자, 콘텐츠는 파트너 id', () => {
    const w = world();
    const c = catalogFrom(w);
    expect(c.channels).toEqual([
      { id: 'ch-dom', isHome: true },
      { id: 'ch-intl', isHome: false },
    ]);
    expect(c.payments.map((p) => p.id)).toEqual([...PAYMENT_IDS]);
    expect(c.managers).toHaveLength(4);
    expect(c.partners).toHaveLength(8);
    expect(c.partners.every((p) => c.managers.some((m) => m.id === p.manager))).toBe(true);
    expect(c.contents).toHaveLength(20);
    expect(c.contents.every((x) => c.partners.some((p) => p.id === x.partnerId && p.name === x.partner))).toBe(true);
    expect(c.campaigns).toHaveLength(w.campaigns.length);
    expect([c.dataStart, c.today]).toEqual([w.startDate, w.endDate]);
  });
  it('원본 행은 결정적이고 날짜·콘텐츠·채널·결제수단순, 행 번호는 2부터', () => {
    const a = worldRecords(world(), '2026-06-01', '2026-06-02');
    expect(a).toEqual(worldRecords(world(), '2026-06-01', '2026-06-02'));
    expect(a[0].line).toBe(2);
    const keys = a.map((r) => `${r.date}|${r.contentId}|${r.channelId}|${r.paymentId}`);
    expect(keys).toEqual([...keys].sort());
  });
});

describe('initialState', () => {
  it('정상: 끝 날짜 7일 전까지 문제 없이 적재, 초기 적재 이력 1건, 저장 버전', () => {
    const w = world();
    const s = initialState(w, NOW);
    expect(initialTo(w)).toBe('2026-06-23');
    expect(s.rows.reduce((m, r) => (r.date > m ? r.date : m), '')).toBe('2026-06-23');
    expect(s.ingests).toEqual([
      { id: 'ing-001', at: NOW, source: 'initial', fileName: null, from: w.startDate, to: '2026-06-23', added: s.rows.length, counts: { malformed: 0, duplicate: 0, existing: 0, 'missing-day': 0 } },
    ]);
    expect(s).toMatchObject({ seed: 42, scenario: 'normal', version: STATE_VERSION, today: '2026-06-30', staged: null, seq: { upload: 0, ingest: 1 }, firstLoadFailed: false });
  });
  it('오류: 세계의 누락일·중복 행·형식 오류가 첫 적재 이력에 남는다', () => {
    const c = initialState(world(42, 'error'), NOW).ingests[0].counts;
    expect(c.malformed).toBeGreaterThan(0);
    expect(c.duplicate).toBeGreaterThan(0);
    expect(c['missing-day']).toBeGreaterThan(0);
  });
  it('빈 데이터: 행·이력 없음', () => {
    expect(initialState(world(42, 'empty'), NOW)).toMatchObject({ rows: [], ingests: [], seq: { upload: 0, ingest: 0 } });
  });
});

describe('샘플 CSV', () => {
  it('정상: 아직 적재하지 않은 마지막 7일, 문제 없음', () => {
    const w = world();
    const rows = sampleRecords(w);
    expect(pendingFrom(w)).toBe('2026-06-24');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.date >= '2026-06-24' && r.date <= '2026-06-30')).toBe(true);
    const report = sampleReport(42, 'normal');
    expect(report.counts).toEqual({ malformed: 0, duplicate: 0, existing: 0, 'missing-day': 0 });
    expect(report.validRows).toBe(rows.length);
  });
  it('seed 1~5 정상은 깨끗하고, 오류는 형식 오류 3건 이상·중복·누락일이 반드시 있다', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 5; seed++) {
      const n = sampleReport(seed, 'normal');
      if (qualityIssues(n.counts) !== 0 || n.counts.existing !== 0) bad.push(`normal:${seed}`);
      const e = sampleReport(seed, 'error').counts;
      if (e.malformed < 3 || e.duplicate < 1 || e['missing-day'] < 1) bad.push(`error:${seed}`);
    }
    expect(bad).toEqual([]);
  }, 30_000);
  it('CSV 파일: 8열 머리글·파일 이름, 다시 읽으면 같은 행 수, 빈 데이터는 머리글만', () => {
    const w = world();
    const file = sampleCsv(w);
    expect(file.fileName).toBe('revenue-analytics-sample-seed-42.csv');
    expect(file.csv.split('\r\n')[0]).toBe('date,content_id,channel_id,payment_id,amount,units,buyers,cancel_amount');
    expect(readRecords(file.csv).records).toHaveLength(sampleRecords(w).length);
    const empty = world(42, 'empty');
    expect(validateCsv(sampleCsv(empty).csv, contextFor(catalogFrom(empty), new Set())).report.fileError).toBe('empty');
  });
});

const denylist = loadDenylist();
// 금칙어 목록이 없는 환경(공개 저장소 클론 등)에서는 건너뛴다. security-check 는 목록이 없으면 실패한다.
describe.skipIf(!denylist)('생성물 금칙어 검사', () => {
  it('seed 1~5 × normal·error 의 카탈로그 이름과 샘플 CSV 에 금칙어가 없다', () => {
    const hits: string[] = [];
    for (let seed = 1; seed <= 5; seed++) {
      for (const scenario of ['normal', 'error'] as const) {
        const w = world(seed, scenario);
        const c = catalogFrom(w);
        const strings = [...c.managers.map((x) => x.name), ...c.partners.map((x) => x.name), ...c.contents.map((x) => x.name), sampleCsv(w).csv];
        if (strings.some((x) => findTerms(x, denylist!).length > 0 || findExact(x, denylist!).length > 0)) hits.push(`${seed}:${scenario}`);
      }
    }
    expect(hits).toEqual([]);
  }, 30_000);
});

describe('오류 주입은 검증을 통과하는 행을 기준으로', () => {
  it('seed 1~5 오류: 끝 4행 = 중복·없는 날짜·모르는 채널·금액 형식, 각각 그 사유로 보고된다', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 5; seed++) {
      const w = world(seed, 'error');
      const recs = sampleRecords(w);
      const tail = recs.slice(-4);
      const report = validateRecords(recs, contextFor(catalogFrom(w), keysOf(initialState(w, NOW).rows))).report;
      const at = (line: number) => report.issues.find((i) => i.line === line);
      const got = [at(tail[0].line)?.kind, at(tail[1].line)?.reason, at(tail[2].line)?.reason, at(tail[3].line)?.reason, tail[2].channelId];
      if (got.join(',') !== `duplicate,invalid-date,unknown-channel,invalid-amount,${UNKNOWN_CHANNEL}`) bad.push(`${seed}:${got.join(',')}`);
    }
    expect(bad).toEqual([]);
  }, 30_000);
});
