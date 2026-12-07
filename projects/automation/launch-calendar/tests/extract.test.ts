import { describe, expect, it } from 'vitest';
import { launchWorld } from '@synthetic/launch-world';
import { LOW_CONFIDENCE } from '../domain';
import { EXTRACT_TASK, extractSchedule, parseExtractResult } from '../extract';

describe('extractSchedule', () => {
  it('뉴스: 제목·파트너·날짜·일정 표현이 모두 있으면 0.9', () => {
    expect(extractSchedule('[가상 뉴스] Studio Aster-07의 신규 콘텐츠 Project Fantasy 01(Game), 2026-07-10 공개 예정')).toEqual({
      ok: true,
      title: 'Project Fantasy 01',
      date: '2026-07-10',
      partner: 'Studio Aster-07',
      productId: null,
      link: null,
      kind: null,
      confidence: 0.9,
      signals: ['title', 'partner', 'date', 'schedule-phrase'],
    });
  });
  it('회의록: 파트너가 없으면 0.75', () => {
    expect(extractSchedule('[가상 회의록] Project Tide 12 공개 일정 공유: 2026-08-01 오픈 목표, 담당 Demo Manager A')).toMatchObject({
      ok: true,
      title: 'Project Tide 12',
      date: '2026-08-01',
      partner: null,
      confidence: 0.75,
    });
  });
  it('날짜가 여러 개면 첫 날짜를 쓰고 신뢰도를 낮춘다', () => {
    const r = extractSchedule('[가상 회의록] Project Ember 05 일정 재조정: 2026-08-20 오픈 목표 (이전 안 2026-08-06)');
    expect(r).toMatchObject({ ok: true, date: '2026-08-20', confidence: 0.55 });
    expect(r.signals).toContain('multiple-dates');
    expect(r.confidence).toBeLessThan(LOW_CONFIDENCE);
  });
  it('실패 유형: 제목 없음·날짜 없음·날짜 형식 오류', () => {
    expect(extractSchedule('[가상 회의록] Studio Gale-11 신규 협업 건 일정 논의, 세부 내용 미정')).toMatchObject({ ok: false, reason: 'no-title', confidence: 0 });
    expect(extractSchedule('[가상 뉴스] Studio Gale-11의 신규 콘텐츠 Project Rift 22, 공개 시점은 추후 안내')).toMatchObject({ ok: false, reason: 'no-date' });
    expect(extractSchedule('[가상 뉴스] Studio Gale-11의 신규 콘텐츠 Project Rift 22, 2026-13-01 공개 예정')).toMatchObject({ ok: false, reason: 'invalid-date' });
  });
  it('날짜 경계: 시각이 붙은 날짜는 추출하고, 숫자가 더 이어지면 날짜로 보지 않는다', () => {
    expect(extractSchedule('Project Tide 01 2026-07-01T10:00 공개 예정')).toMatchObject({ ok: true, date: '2026-07-01' });
    expect(extractSchedule('Project Tide 01 2026-07-010')).toMatchObject({ ok: false, reason: 'no-date' });
    expect(extractSchedule('Project Tide 01 12026-07-01')).toMatchObject({ ok: false, reason: 'no-date' });
  });
  it('콘텐츠 이름이 여러 개면 첫 이름을 쓰고 신뢰도를 낮춘다', () => {
    const r = extractSchedule('[가상 회의록] Project Tide 01 and Project Echo 02 on 2026-07-01 launch');
    expect(r).toMatchObject({ ok: true, title: 'Project Tide 01', confidence: 0.55 });
    expect(r.signals).toContain('multiple-titles');
    expect(extractSchedule('Project Tide 01, Project Tide 01 2026-07-01 공개 예정').signals).not.toContain('multiple-titles');
  });
  it('parseExtractResult: 모양이 맞는 결과만 통과, 아니면 invalid-output 실패', () => {
    const good = extractSchedule('[가상 뉴스] Studio Aster-07의 신규 콘텐츠 Project Fantasy 01(Game), 2026-07-10 공개 예정');
    expect(parseExtractResult(good)).toEqual(good);
    const fail = extractSchedule('[가상 뉴스] 내용 없음');
    expect(parseExtractResult(fail)).toEqual(fail);
    // 올바른 결과에서 한 필드만 바꿔 각 검사를 따로 시험한다.
    for (const bad of [undefined, null, 'x', {},
      { ...good, date: 'nope' }, { ...good, date: '2026-13-01' }, { ...good, title: '' }, { ...good, title: '  ' }, { ...good, title: 3 },
      { ...good, partner: 3 }, { ...good, partner: undefined },
      { ...good, confidence: 2 }, { ...good, confidence: -0.1 }, { ...good, confidence: Number.NaN }, { ...good, confidence: '0.5' },
      { ...good, signals: ['title', 'nope'] }, { ...good, signals: 'title' },
      { ...fail, reason: 'whatever' }, { ...fail, confidence: 0.5 }]) {
      expect(parseExtractResult(bad)).toEqual({ ok: false, reason: 'invalid-output', confidence: 0, signals: [] });
    }
  });
  it('결정적이다', () => {
    const text = '[가상 뉴스] Studio Aster-07의 신규 콘텐츠 Project Fantasy 01(Game), 2026-07-10 공개 예정';
    expect(extractSchedule(text)).toEqual(extractSchedule(text));
    expect(EXTRACT_TASK).toBe('launch-calendar.extract');
  });
  it('스토어 목록: 상품 ID·링크·업데이트 종류를 읽고 신뢰도를 올린다(상한 1)', () => {
    expect(
      extractSchedule('[가상 스토어 목록] Project Tide 01 업데이트 · Studio Iris-01 · 공개 예정 2026-07-05 · 상품 ID pid-1234 · 링크 vstore/project-tide-01'),
    ).toEqual({
      ok: true,
      title: 'Project Tide 01',
      date: '2026-07-05',
      partner: 'Studio Iris-01',
      productId: 'pid-1234',
      link: 'vstore/project-tide-01',
      kind: 'update',
      confidence: 1,
      signals: ['title', 'partner', 'date', 'schedule-phrase', 'product-id', 'link'],
    });
  });
  it('뉴스의 링크만 있으면 링크만 읽고, 상품 ID 는 숫자 4자리만 본다', () => {
    expect(extractSchedule('[가상 뉴스] Studio Iris-01의 신규 콘텐츠 Project Tide 01, 2026-07-05 공개 예정 · 링크 vstore/project-tide-01')).toMatchObject({
      ok: true, productId: null, link: 'vstore/project-tide-01', kind: null, confidence: 1,
    });
    expect(extractSchedule('Project Tide 01 2026-07-05 pid-12345')).toMatchObject({ ok: true, productId: null });
  });
  it('parseExtractResult: 상품 ID·링크·종류의 모양도 검증한다', () => {
    const good = extractSchedule('[가상 스토어 목록] Project Tide 01 · Studio Iris-01 · 공개 예정 2026-07-05 · 상품 ID pid-1234 · 링크 vstore/project-tide-01');
    expect(parseExtractResult(good)).toEqual(good);
    for (const bad of [{ ...good, kind: 'x' }, { ...good, kind: undefined }, { ...good, productId: 3 }, { ...good, link: 5 }, { ...good, productId: undefined },
      { ...good, link: undefined }]) {
      expect(parseExtractResult(bad)).toEqual({ ok: false, reason: 'invalid-output', confidence: 0, signals: [] });
    }
    for (const kind of [null, 'release', 'update'] as const) expect(parseExtractResult({ ...good, kind })).toEqual({ ...good, kind });
    expect(parseExtractResult({ ...good, productId: null, link: null })).toMatchObject({ ok: true, productId: null, link: null });
  });
  it('parseExtractResult: 상품 ID 는 pid-숫자4자리, 링크는 vstore/소문자-경로 형식만 받는다', () => {
    const good = extractSchedule('Project Tide 01 2026-07-05 pid-1234 vstore/x');
    expect(parseExtractResult(good)).toEqual(good);
    for (const productId of ['', 'PID-9', 'pid-123', 'pid-12345', 'pid-1234 ', 'x'.repeat(500)]) {
      expect(parseExtractResult({ ...good, productId }).ok).toBe(false);
    }
    for (const link of ['', 'scheme:vstore/x', '//vstore/x', 'vstore/', 'vstore/X', 'vstore/a/b', 'vstore/a-', 'vstore/-a', 'vstore/a--b']) {
      expect(parseExtractResult({ ...good, link }).ok).toBe(false);
    }
    expect(parseExtractResult({ ...good, link: 'vstore/project-tide-01' })).toMatchObject({ ok: true, link: 'vstore/project-tide-01' });
  });
  it('종류는 문장에 업데이트 표현이 있을 때만 update, 없으면 비운다(null)', () => {
    const kindOf = (s: string) => {
      const r = extractSchedule(`Project Tide 01 2026-07-05 ${s}`);
      return r.ok ? r.kind : 'fail';
    };
    expect(kindOf('[가상 스토어 목록] 업데이트 · pid-1234')).toBe('update');
    for (const s of ['update', 'Update', 'UPDATE', 'updates', '(update)', '업데이트', '업데이트가', '일정 업데이트 공유']) expect(kindOf(s), s).toBe('update');
    for (const s of ['', '신규 콘텐츠', 'updated', 'pre-update', 'update2', 'updates_x', '비업데이트', '재업데이트']) expect(kindOf(s), s).toBeNull();
    expect(extractSchedule('[가상 회의록] Project Tide 12 공개 일정 공유: 2026-08-01 오픈 목표, 담당 Demo Manager A')).toMatchObject({ ok: true, kind: null });
  });
  it('부정 표현(업데이트 없음·업데이트 예정 없음·업데이트는 없…·no update)은 update 가 아니다(null)', () => {
    const kindOf = (s: string) => {
      const r = extractSchedule(`Project Tide 01 2026-07-05 ${s}`);
      return r.ok ? r.kind : 'fail';
    };
    for (const s of [
      '업데이트 없음', '업데이트 예정 없음', '업데이트는 없습니다', '업데이트가 없다', '업데이트 예정은 없음', '업데이트없음',
      'no update', 'No updates', 'NO UPDATE planned', 'no  update',
    ]) {
      expect(kindOf(s), s).toBeNull();
    }
    // 부정이 아닌 업데이트 표현이 따로 있으면 update.
    expect(kindOf('업데이트 공유 · 추가 업데이트 없음')).toBe('update');
    expect(kindOf('update notes, no update to dates')).toBe('update');
    // 부정 낱말이 붙어도 다른 문맥이면 그대로 update.
    for (const s of ['업데이트 일정 공유', 'not only update', 'update now']) expect(kindOf(s), s).toBe('update');
  });
  it('상품 ID·링크 경계: 문장부호는 끊고, 더 이어지는 ID·대문자·하위 경로는 읽지 않는다', () => {
    const keys = (s: string) => {
      const r = extractSchedule(`Project Tide 01 2026-07-05 ${s}`);
      return r.ok ? [r.productId, r.link] : 'fail';
    };
    expect(keys('pid-1234.')).toEqual(['pid-1234', null]);
    expect(keys('(pid-1234)')).toEqual(['pid-1234', null]);
    expect(keys('상품ID:pid-1234,')).toEqual(['pid-1234', null]);
    expect(keys('pid-1234번')).toEqual(['pid-1234', null]);
    for (const s of ['pid-1234-5', 'pid-1234_5', 'pid-12345', 'Pid-1234', 'xpid-1234']) expect(keys(s), s).toEqual([null, null]);
    expect(keys('vstore/project-tide-01.')).toEqual([null, 'vstore/project-tide-01']);
    expect(keys('vstore/project-tide-01,')).toEqual([null, 'vstore/project-tide-01']);
    expect(keys('(vstore/abc)')).toEqual([null, 'vstore/abc']);
    expect(keys('vstore/abc에서')).toEqual([null, 'vstore/abc']);
    for (const s of ['vstore/Project-Tide-01', 'vstore/project-Tide-01', 'vstore/project-tide-01-', 'vstore/a/b', 'vstore/a_b', 'myvstore/abc', 'vstore/한글']) {
      expect(keys(s), s).toEqual([null, null]);
    }
  });
  it('신뢰도: 상품 ID 만 있고 파트너·일정 표현이 없으면 0.6', () => {
    expect(extractSchedule('Project Tide 01 2026-07-05 pid-1234')).toEqual({
      ok: true, title: 'Project Tide 01', date: '2026-07-05', partner: null, productId: 'pid-1234', link: null, kind: null, confidence: 0.6,
      signals: ['title', 'date', 'product-id'],
    });
  });
  it('실제 세계 소식(시드 1~20): 상품 ID·링크·업데이트 판정이 이전 규칙과 같고, 업데이트가 아니면 종류를 비운다', () => {
    // 이전 규칙(경계 보강 전). 세계 문장에서는 결과가 달라지지 않아야 한다.
    const OLD_PID = /\bpid-\d{4}\b/;
    const OLD_LINK = /\bvstore\/[a-z0-9-]+/;
    const OLD_UPDATE = /업데이트|\bupdate\b/i;
    let seen = 0;
    for (let seed = 1; seed <= 20; seed++) {
      for (const f of launchWorld(seed, 'normal').feed) {
        const r = extractSchedule(f.text);
        if (!r.ok) continue;
        seen += 1;
        expect(r.productId, f.text).toBe(OLD_PID.exec(f.text)?.[0] ?? null);
        expect(r.link, f.text).toBe(OLD_LINK.exec(f.text)?.[0] ?? null);
        expect(r.kind, f.text).toBe(OLD_UPDATE.test(f.text) ? 'update' : null);
        if (f.source !== 'store') expect(r.kind, f.text).toBeNull();
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
