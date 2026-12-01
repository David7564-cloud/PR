import { describe, expect, it } from 'vitest';
import { toCsv } from '@shared/demo-kit/csv';
import {
  aggregateStats,
  isReferralCode,
  MAX_MANAGERS,
  referralCode,
  referralLink,
  STATS_CSV_COLUMNS,
  statsCsvRows,
  validateApplication,
  validateManagerName,
} from '../domain';
import { encodeQr } from '../qr';
import { application, manager, TODAY, VALID_FORM, visit } from './helpers';

describe('추천 코드', () => {
  it('이름 slug + 순번 2자리, 소문자, 결정적', () => {
    expect(referralCode('Demo Manager A', 1)).toBe('demo-manager-a-01');
    expect(referralCode('Very Long Referral Owner Name', 5)).toBe('very-long-referral-o-05');
    expect(referralCode('abcdefghijklmnopqrs tuv', 7)).toBe('abcdefghijklmnopqrs-07');
    expect(referralCode('가상 담당자', 3)).toBe('ref-03');
    expect(referralCode('Demo Manager A', 120)).toBe('demo-manager-a-120');
  });
  it('isReferralCode: 소문자·숫자·하이픈, 32자 이하', () => {
    expect(isReferralCode('demo-manager-a-01')).toBe(true);
    expect(isReferralCode('Demo-01')).toBe(false);
    expect(isReferralCode('a--b')).toBe(false);
    expect(isReferralCode('-a')).toBe(false);
    expect(isReferralCode('a'.repeat(33))).toBe(false);
    expect(isReferralCode(7)).toBe(false);
  });
  it('추천 링크는 데모 해시 경로이고, 가장 긴 코드·언어도 QR 버전 5 안에 든다', () => {
    expect(referralLink('demo-manager-a-01', 'ja')).toBe('#/demo/partner-landing?ref=demo-manager-a-01&hl=ja');
    const longest = referralLink(referralCode('x'.repeat(40), 999), 'zh');
    expect(longest).not.toMatch(/https?:/);
    expect(encodeQr(longest).version).toBeLessThanOrEqual(5);
  });
});

describe('담당자 이름 검증', () => {
  const existing = [manager('demo-manager-a-01', 'Demo Manager A')];
  it('공백 정리 후 통과', () => {
    expect(validateManagerName('  Sample   Owner ', existing)).toEqual({ ok: true, value: 'Sample Owner' });
  });
  it('필수·길이·중복(대소문자 무시)·최대 인원', () => {
    expect(validateManagerName('', existing)).toEqual({ ok: false, error: 'required' });
    expect(validateManagerName(42, existing)).toEqual({ ok: false, error: 'required' });
    expect(validateManagerName('x'.repeat(41), existing)).toEqual({ ok: false, error: 'too-long' });
    expect(validateManagerName('demo manager a', existing)).toEqual({ ok: false, error: 'duplicate' });
    const full = Array.from({ length: MAX_MANAGERS }, (_, i) => manager(`m-${i}`, `Owner ${i}`));
    expect(validateManagerName('New Owner', full)).toEqual({ ok: false, error: 'too-many' });
  });
});

describe('신청 폼 검증', () => {
  it('올바른 입력은 다듬어서 통과(메일 소문자)', () => {
    const r = validateApplication({ ...VALID_FORM, company: '  Studio Sample-01 ', email: 'Sample.Team@Example.com' });
    expect(r).toEqual({
      ok: true,
      value: { company: 'Studio Sample-01', contact: 'Demo Contact 01', email: 'sample.team@example.com', contentType: 'Game', message: '' },
    });
  });
  it('필수·형식·example.com 전용·유형·동의', () => {
    expect(validateApplication({})).toEqual({
      ok: false,
      errors: { company: 'required', contact: 'required', email: 'required', contentType: 'required', consent: 'consent' },
    });
    const at = '@';
    expect(validateApplication({ ...VALID_FORM, email: 'not-an-email' })).toMatchObject({ ok: false, errors: { email: 'invalid-email' } });
    expect(validateApplication({ ...VALID_FORM, email: `team${at}other.test` })).toMatchObject({ ok: false, errors: { email: 'example-only' } });
    expect(validateApplication({ ...VALID_FORM, contentType: 'Board' })).toMatchObject({ ok: false, errors: { contentType: 'invalid-type' } });
    expect(validateApplication({ ...VALID_FORM, message: 'x'.repeat(501) })).toMatchObject({ ok: false, errors: { message: 'too-long' } });
    expect(validateApplication({ ...VALID_FORM, consent: 'yes' })).toMatchObject({ ok: false, errors: { consent: 'consent' } });
  });
});

describe('aggregateStats', () => {
  const state = {
    today: TODAY,
    managers: [manager('owner-a-01', 'Owner A'), manager('owner-b-02', 'Owner B')],
    visits: [
      visit('visit-0001', TODAY, 'owner-a-01', 'ko'),
      visit('visit-0002', TODAY, 'owner-a-01', 'ja'),
      visit('visit-0003', '2026-06-20', 'owner-b-02', 'en'),
      visit('visit-0004', '2026-06-29', 'gone-03', 'zh'),
      visit('visit-0005', '2026-06-01', 'owner-a-01', 'ko'),
    ],
    applications: [application('app-0001', TODAY, 'owner-a-01', 'ja'), application('app-0002', TODAY, null, 'en'), application('app-0003', '2026-06-01', 'owner-a-01')],
  };
  const st = aggregateStats(state);
  it('기간은 오늘 포함 14일, 기간 밖 기록은 빠진다', () => {
    expect(st.from).toBe('2026-06-17');
    expect(st.byDay).toHaveLength(14);
    expect(st.byDay[13]).toEqual({ date: TODAY, visits: 2, applications: 2 });
    expect(st.totals).toEqual({ visits: 4, applications: 2, attributed: 1, rate: 0.25 });
  });
  it('담당자 행: 등록 순 → 등록되지 않은 코드 → 직접', () => {
    expect(st.byManager).toEqual([
      { code: 'owner-a-01', name: 'Owner A', registered: true, visits: 2, applications: 1, rate: 0.5 },
      { code: 'owner-b-02', name: 'Owner B', registered: true, visits: 1, applications: 0, rate: 0 },
      { code: 'gone-03', name: null, registered: false, retired: false, visits: 1, applications: 0, rate: 0 },
      { code: null, name: null, registered: false, visits: 0, applications: 1, rate: null },
    ]);
  });
  it('언어 행은 네 언어 고정 순서, 방문 0 이면 전환율 null', () => {
    expect(st.byLang.map((l) => [l.lang, l.visits, l.applications, l.rate])).toEqual([
      ['ko', 1, 0, 0],
      ['en', 1, 0, 0],
      ['ja', 1, 1, 1],
      ['zh', 1, 0, 0],
    ]);
    expect(aggregateStats({ ...state, visits: [], applications: [] }).byLang.every((l) => l.rate === null)).toBe(true);
  });
  it('CSV 긴 형식: 머리글과 차원별 행', () => {
    const csv = toCsv(statsCsvRows(st), STATS_CSV_COLUMNS).split('\r\n');
    expect(csv[0]).toBe('dimension,key,label,visits,applications,conversion_rate');
    expect(csv[1]).toBe('manager,owner-a-01,Owner A,2,1,0.5000');
    expect(csv[4]).toBe('manager,direct,direct,0,1,');
    expect(csv.filter((l) => l.startsWith('day,'))).toHaveLength(14);
    expect(csv.filter((l) => l.startsWith('lang,'))).toHaveLength(4);
  });
});

describe('이름 정규화·코드 고유성(추가)', () => {
  it('추천 코드 slug: 전각 영숫자는 반각으로, 발음 구별 기호는 떼고, 한글·가나만 있으면 ref', () => {
    expect(referralCode('Ｄｅｍｏ Ｏｗｎｅｒ ７', 1)).toBe('demo-owner-7-01');
    expect(referralCode('Zoë Ånström', 2)).toBe('zoe-anstrom-02');
    expect(referralCode('デモ担当', 4)).toBe('ref-04');
    expect(referralCode('가상 Owner 7', 5)).toBe('owner-7-05');
    expect(referralCode('!!! ---', 6)).toBe('ref-06');
    expect(referralCode('', 7)).toBe('ref-07');
    for (const name of ['Ｄｅｍｏ Ｏｗｎｅｒ ７', 'Zoë Ånström', 'デモ担当', '가상 담당자', '!!!']) {
      expect(isReferralCode(referralCode(name, 12)), name).toBe(true);
    }
  });
  it('순번이 다르면 이름과 상관없이 코드가 다르다(마지막 부분이 순번)', () => {
    const names = ['Owner', 'Owner 01', 'owner-01', 'Owner 1', '가상', 'デモ', 'a', 'a 1', 'a-10', 'Ｏｗｎｅｒ'];
    const codes = new Set<string>();
    let n = 0;
    for (let round = 0; round < 12; round++) for (const name of names) codes.add(referralCode(name, ++n));
    expect(codes.size).toBe(n);
  });
  it('중복 판정은 NFKC·대소문자·공백을 무시한다(전각·조합형 한글·전각 공백)', () => {
    const existing = [manager('demo-manager-a-01', 'Demo Manager A'), manager('ref-02', '가상 담당자')];
    expect(validateManagerName('Ｄｅｍｏ　Ｍａｎａｇｅｒ　Ａ', existing)).toEqual({ ok: false, error: 'duplicate' });
    expect(validateManagerName('가상 담당자'.normalize('NFD'), existing)).toEqual({ ok: false, error: 'duplicate' });
    expect(validateManagerName('가상  담당자 ', existing)).toEqual({ ok: false, error: 'duplicate' });
    expect(validateManagerName('デモ担当', existing)).toEqual({ ok: true, value: 'デモ担当' });
  });
  it('이름 길이는 글자(코드 포인트) 수로 센다', () => {
    expect(validateManagerName('😀'.repeat(40), [])).toMatchObject({ ok: true });
    expect(validateManagerName('😀'.repeat(41), [])).toEqual({ ok: false, error: 'too-long' });
  });
});

describe('통계 CSV 일자 행(추가)', () => {
  it('일자 행은 직접 신청이 섞여 있어 전환율 칸을 비운다(100% 를 넘는 거짓 비율 방지)', () => {
    const st = aggregateStats({
      today: TODAY,
      managers: [manager('owner-a-01', 'Owner A')],
      visits: [visit('visit-0001', TODAY, 'owner-a-01')],
      applications: [application('app-0001', TODAY, null), application('app-0002', TODAY, null), application('app-0003', TODAY, 'owner-a-01')],
    });
    expect(st.totals).toEqual({ visits: 1, applications: 3, attributed: 1, rate: 1 });
    const rows = statsCsvRows(st);
    expect(rows.filter((r) => r.dimension === 'day').every((r) => r.rate === null)).toBe(true);
    expect(rows.every((r) => r.rate === null || r.rate <= 1)).toBe(true);
    const csv = toCsv(rows, STATS_CSV_COLUMNS).split('\r\n');
    expect(csv).toContain(`day,${TODAY},${TODAY},1,3,`);
  });
});

describe('직접 방문(추가)', () => {
  it('코드 없는 방문은 직접 행과 합계·일자 방문에만 들어가고, 전환율 분모(추천 방문)와 언어 행에는 들어가지 않는다', () => {
    const st = aggregateStats({
      today: TODAY,
      managers: [manager('owner-a-01', 'Owner A')],
      visits: [visit('visit-0001', TODAY, 'owner-a-01', 'ko'), { id: 'visit-0002', date: TODAY, ref: null, lang: 'ko', origin: 'live' }],
      applications: [application('app-0001', TODAY, 'owner-a-01', 'ko')],
    });
    expect(st.totals).toEqual({ visits: 2, applications: 1, attributed: 1, rate: 1 });
    expect(st.byManager).toEqual([
      { code: 'owner-a-01', name: 'Owner A', registered: true, visits: 1, applications: 1, rate: 1 },
      { code: null, name: null, registered: false, visits: 1, applications: 0, rate: null },
    ]);
    expect(st.byDay[13]).toEqual({ date: TODAY, visits: 2, applications: 1 });
    expect(st.byLang[0]).toEqual({ lang: 'ko', visits: 1, applications: 1, rate: 1 });
  });
});

describe('보이지 않는 글자·길이(검토 반영)', () => {
  const existing = [manager('demo-manager-a-01', 'Demo Manager A')];
  it('제로폭·제어 문자만 있는 이름은 필수 오류, 섞여 있으면 지우고 비교·저장한다', () => {
    expect(validateManagerName('​‍﻿', existing)).toEqual({ ok: false, error: 'required' });
    expect(validateManagerName('\u0007\u0000', existing)).toEqual({ ok: false, error: 'required' });
    expect(validateManagerName('Demo​ Manager­ A', existing)).toEqual({ ok: false, error: 'duplicate' });
    expect(validateManagerName('Sample​ Owner\u0007', existing)).toEqual({ ok: true, value: 'Sample Owner' });
    expect(validateManagerName(`${'x'.repeat(40)}​`, existing)).toEqual({ ok: true, value: 'x'.repeat(40) });
  });
  it('신청 폼 길이는 코드 포인트로 세고, 한 줄 칸의 보이지 않는 글자는 지운다', () => {
    expect(validateApplication({ ...VALID_FORM, company: '😀'.repeat(60) })).toMatchObject({ ok: true });
    expect(validateApplication({ ...VALID_FORM, company: '😀'.repeat(61) })).toMatchObject({ ok: false, errors: { company: 'too-long' } });
    expect(validateApplication({ ...VALID_FORM, contact: '😀'.repeat(40) })).toMatchObject({ ok: true });
    expect(validateApplication({ ...VALID_FORM, message: '😀'.repeat(500) })).toMatchObject({ ok: true });
    expect(validateApplication({ ...VALID_FORM, message: '😀'.repeat(501) })).toMatchObject({ ok: false, errors: { message: 'too-long' } });
    expect(validateApplication({ ...VALID_FORM, company: '​⁠' })).toMatchObject({ ok: false, errors: { company: 'required' } });
    expect(validateApplication({ ...VALID_FORM, message: 'line 1\nline 2' })).toMatchObject({ ok: true, value: { message: 'line 1\nline 2' } });
  });
});
