import { describe, expect, it } from 'vitest';
import { MAX_ISSUES, type RawRecord } from '../domain';
import { canLoad, contextFor, emptyReport, keysOf, missingDays, validateCsv, validateRecords } from '../validate';
import { CATALOG, CSV_HEADER, row } from './helpers';

const CTX = contextFor(CATALOG, new Set(['2026-06-20|ttl-001|mkt-1']));
const csv = (...lines: string[]) => [CSV_HEADER, ...lines].join('\r\n');

describe('validateCsv', () => {
  it('형식 오류 6종·중복·이미 적재·누락일을 순서대로 기록하고, 통과한 행만 돌려준다', () => {
    const { report, rows } = validateCsv(
      csv(
        '2026-06-21,ttl-001,mkt-1,100,5',
        '2026-06-21,ttl-001,mkt-1,100,5',
        '2026-06-20,ttl-001,mkt-1,50,1',
        '2026-06-23,ttl-001,mkt-1,80,2',
        '2026-02-30,ttl-001,mkt-1,1,1',
        '2026-06-24,ttl-999,mkt-1,1,1',
        '2026-06-24,ttl-001,mkt-9,1,1',
        '2026-06-24,ttl-001,mkt-1,-5,1',
        '2026-06-24,ttl-001,mkt-1,5,1.5',
        '2026-06-24,ttl-001,mkt-1',
      ),
      CTX,
    );
    expect(rows).toEqual([row('2026-06-21', 'ttl-001', 'mkt-1', 100, 5), row('2026-06-23', 'ttl-001', 'mkt-1', 80, 2)]);
    expect(report).toMatchObject({ fileError: null, totalRows: 10, validRows: 2, from: '2026-06-21', to: '2026-06-23', truncated: false });
    expect(report.counts).toEqual({ malformed: 6, duplicate: 1, existing: 1, 'missing-day': 1 });
    expect(report.issues.map((i) => `${i.kind}:${i.line}:${i.reason}`)).toEqual([
      'duplicate:3:null',
      'existing:4:null',
      'malformed:6:invalid-date',
      'malformed:7:unknown-content',
      'malformed:8:unknown-channel',
      'malformed:9:invalid-amount',
      'malformed:10:invalid-units',
      'malformed:11:column-count',
      'missing-day:null:null',
    ]);
    expect(report.issues[8]).toEqual({ kind: 'missing-day', line: null, reason: null, date: '2026-06-22', contentId: 'ttl-001', channelId: 'mkt-1' });
    expect(canLoad(report)).toBe(true);
  });
  it('파일 오류는 행 없이 보고서만', () => {
    const r = validateCsv('date,amount\n1,2\n', CTX);
    expect(r).toEqual({ report: emptyReport('missing-columns', ['content_id', 'channel_id', 'units']), rows: [] });
    expect(canLoad(r.report)).toBe(false);
  });
});

describe('validateRecords', () => {
  it('문제 행 목록은 MAX_ISSUES 까지만 담고 건수는 모두 센다', () => {
    const records: RawRecord[] = Array.from({ length: 250 }, (_, i) => ({
      line: i + 2, columnsOk: true, date: 'bad', contentId: 'ttl-001', channelId: 'mkt-1', amount: '1', units: '1',
    }));
    const { report } = validateRecords(records, CTX);
    expect(report.counts.malformed).toBe(250);
    expect(report.issues).toHaveLength(MAX_ISSUES);
    expect(report.truncated).toBe(true);
    expect(canLoad(report)).toBe(false);
  });
});

describe('missingDays·keysOf', () => {
  it('시리즈마다 첫 날~끝 날 사이의 빠진 날짜, 콘텐츠·채널·날짜순', () => {
    const rows = [
      row('2026-06-05', 'ttl-002', 'mkt-1', 1),
      row('2026-06-01', 'ttl-001', 'mkt-1', 1),
      row('2026-06-04', 'ttl-001', 'mkt-1', 1),
      row('2026-06-03', 'ttl-002', 'mkt-1', 1),
    ];
    expect(missingDays(rows).map((d) => `${d.contentId}:${d.date}`)).toEqual(['ttl-001:2026-06-02', 'ttl-001:2026-06-03', 'ttl-002:2026-06-04']);
    expect(keysOf(rows).has('2026-06-01|ttl-001|mkt-1')).toBe(true);
  });
});

describe('검토 반영: 날짜 범위·적재분과의 틈·형식 오류 날짜', () => {
  it('데이터 기간(시작일~오늘) 밖의 날짜는 형식 오류 out-of-range, 누락일 계산이 커지지 않는다', () => {
    const { report, rows } = validateCsv(
      csv('2030-01-01,ttl-001,mkt-1,1,1', '0100-01-01,ttl-001,mkt-1,1,1', '2026-04-01,ttl-001,mkt-1,1,1', '2026-06-21,ttl-001,mkt-1,1,1'),
      CTX,
    );
    expect(rows.map((r) => r.date)).toEqual(['2026-06-21']);
    expect(report.issues.filter((i) => i.kind === 'malformed').map((i) => `${i.line}:${i.reason}`)).toEqual([
      '2:out-of-range',
      '3:out-of-range',
      '4:out-of-range',
    ]);
    expect(report.counts['missing-day']).toBe(0);
    expect(report.issues.length).toBeLessThan(10);
  });
  it('이미 적재된 마지막 날짜와 업로드 첫 날짜 사이의 틈도 누락일(경고, 적재는 가능)', () => {
    const ctx = contextFor(CATALOG, new Set(['2026-06-20|ttl-001|mkt-1', '2026-06-19|ttl-001|mkt-1']));
    const { report } = validateCsv(csv('2026-06-23,ttl-001,mkt-1,1,1', '2026-06-24,ttl-001,mkt-1,1,1'), ctx);
    expect(report.issues.filter((i) => i.kind === 'missing-day').map((i) => i.date)).toEqual(['2026-06-21', '2026-06-22']);
    expect(canLoad(report)).toBe(true);
  });
  it('형식 오류 행의 날짜는 누락일로 두 번 세지 않는다', () => {
    const { report } = validateCsv(csv('2026-06-21,ttl-001,mkt-1,1,1', '2026-06-22,ttl-001,mkt-1,bad,1', '2026-06-23,ttl-001,mkt-1,1,1'), CTX);
    expect(report.counts).toEqual({ malformed: 1, duplicate: 0, existing: 0, 'missing-day': 0 });
  });
  it('missingDays: 적재된 마지막 날짜를 시작점으로 쓰고, 덮인 날짜는 건너뛴다', () => {
    const rows = [row('2026-06-05', 'ttl-001', 'mkt-1', 1)];
    const last = new Map([['ttl-001|mkt-1', '2026-06-01']]);
    expect(missingDays(rows, last).map((d) => d.date)).toEqual(['2026-06-02', '2026-06-03', '2026-06-04']);
    expect(missingDays(rows, last, new Set(['2026-06-03|ttl-001|mkt-1'])).map((d) => d.date)).toEqual(['2026-06-02', '2026-06-04']);
  });
});
