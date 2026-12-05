import { describe, expect, it } from 'vitest';
import { LOW_CONFIDENCE } from '../domain';
import { EXTRACT_TASK, extractSchedule, parseExtractResult } from '../extract';

describe('extractSchedule', () => {
  it('뉴스: 제목·파트너·날짜·일정 표현이 모두 있으면 0.9', () => {
    expect(extractSchedule('[가상 뉴스] Studio Aster-07의 신규 콘텐츠 Project Fantasy 01(Game), 2026-07-10 공개 예정')).toEqual({
      ok: true,
      title: 'Project Fantasy 01',
      date: '2026-07-10',
      partner: 'Studio Aster-07',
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
    for (const bad of [undefined, null, 'x', {}, { ok: true, title: 'A', date: 'nope', partner: null, confidence: 0.5, signals: [] },
      { ok: true, title: '', date: '2026-07-01', partner: null, confidence: 0.5, signals: [] },
      { ok: true, title: 'A', date: '2026-07-01', partner: 3, confidence: 0.5, signals: [] },
      { ok: true, title: 'A', date: '2026-07-01', partner: null, confidence: 2, signals: [] },
      { ok: false, reason: 'whatever', confidence: 0, signals: [] }]) {
      expect(parseExtractResult(bad)).toEqual({ ok: false, reason: 'invalid-output', confidence: 0, signals: [] });
    }
  });
  it('결정적이다', () => {
    const text = '[가상 뉴스] Studio Aster-07의 신규 콘텐츠 Project Fantasy 01(Game), 2026-07-10 공개 예정';
    expect(extractSchedule(text)).toEqual(extractSchedule(text));
    expect(EXTRACT_TASK).toBe('launch-calendar.extract');
  });
});
