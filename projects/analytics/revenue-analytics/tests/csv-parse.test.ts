import { describe, expect, it } from 'vitest';
import { parseCsv, parseCsvLines, readRecords } from '../csv-parse';
import { MAX_UPLOAD_CHARS, MAX_UPLOAD_ROWS } from '../domain';
import { CSV_HEADER } from './helpers';

const LINE = '2026-06-24,ttl-001,ch-dom,pm-card,1,1,1,0';

describe('parseCsv', () => {
  it('BOM·따옴표·"" ·CRLF·빈 줄·따옴표 안 줄바꿈', () => {
    expect(parseCsv('﻿a,b\r\n"x,y","say ""hi"""\r\n\r\n"line\nbreak",\n')).toEqual([
      ['a', 'b'],
      ['x,y', 'say "hi"'],
      ['line\nbreak', ''],
    ]);
  });
  it('마지막 줄바꿈이 없어도 마지막 행을 읽는다', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseCsv('')).toEqual([]);
  });
});

describe('readRecords', () => {
  it('머리글은 대소문자·공백·순서를 따지지 않고, 행 번호는 머리글 = 1', () => {
    const r = readRecords(' Units ,DATE,content_id,channel_id,payment_id,amount,buyers,cancel_amount\n5,2026-06-24,ttl-001,ch-dom,pm-card,100,4,0\n2026-06-24,ttl-001\n');
    expect(r.fileError).toBeNull();
    expect(r.records).toEqual([
      { line: 2, columnsOk: true, date: '2026-06-24', contentId: 'ttl-001', channelId: 'ch-dom', paymentId: 'pm-card', amount: '100', units: '5', buyers: '4', cancelAmount: '0' },
      { line: 3, columnsOk: false, date: 'ttl-001', contentId: '', channelId: '', paymentId: '', amount: '', units: '2026-06-24', buyers: '', cancelAmount: '' },
    ]);
  });
  it('파일 오류: 빈 파일·머리글만·필요한 열 없음·너무 큼·행이 너무 많음', () => {
    expect(readRecords('').fileError).toBe('empty');
    expect(readRecords(`${CSV_HEADER}\r\n`).fileError).toBe('empty');
    expect(readRecords('date,amount\n2026-06-24,1\n')).toEqual({
      records: [], fileError: 'missing-columns', missingColumns: ['content_id', 'channel_id', 'payment_id', 'units', 'buyers', 'cancel_amount'],
    });
    expect(readRecords('a'.repeat(MAX_UPLOAD_CHARS + 1)).fileError).toBe('too-large');
    const many = [CSV_HEADER, ...Array.from({ length: MAX_UPLOAD_ROWS + 1 }, () => LINE)].join('\n');
    expect(readRecords(many).fileError).toBe('too-many-rows');
  });
  it('이전 5열 형식은 새 열 3개가 없어 거절한다', () => {
    expect(readRecords('date,content_id,channel_id,amount,units\n2026-06-24,ttl-001,ch-dom,100,5\n')).toEqual({
      records: [], fileError: 'missing-columns', missingColumns: ['payment_id', 'buyers', 'cancel_amount'],
    });
  });
});

describe('실제 줄 번호·닫히지 않은 따옴표', () => {
  it('빈 줄·따옴표 안 줄바꿈 뒤에도 행 번호는 파일의 실제 줄 번호', () => {
    const r = readRecords(`${CSV_HEADER}\n\n${LINE}\n"2026-06-24",ttl-001,"ch\n-dom",pm-card,1,1,1,0\n${LINE}\n`);
    expect(r.records.map((x) => x.line)).toEqual([3, 4, 6]);
    expect(parseCsvLines('a\n\n"x\ny",z\nb')).toEqual({ rows: [['a'], ['x\ny', 'z'], ['b']], lines: [1, 3, 5], unclosedQuote: false });
  });
  it('따옴표가 닫히지 않은 채 파일이 끝나면 파일 오류', () => {
    expect(parseCsvLines('a,"b\nc,d\n').unclosedQuote).toBe(true);
    expect(readRecords(`${CSV_HEADER}\n2026-06-24,"ttl-001,ch-dom,pm-card,1,1,1,0\n${LINE}\n`)).toEqual({ records: [], fileError: 'unclosed-quote', missingColumns: [] });
  });
});
