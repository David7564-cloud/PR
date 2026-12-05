import { describe, expect, it } from 'vitest';
import { toCsv } from '@shared/demo-kit/csv';
import {
  canDraft, capLeft, countByStatus, filterLeads, isExampleEmail, LEAD_CSV_COLUMNS, nothingToSend, sendQueue, sentOn, STATUSES,
  validateContact, validateDraftEdit, validateSettings, type SendLog,
} from '../domain';
import { makeLead } from './helpers';

describe('isExampleEmail', () => {
  it('example.com 주소만 참', () => {
    expect(isExampleEmail('studio.aster.07@example.com')).toBe(true);
    expect(isExampleEmail('Hello@Example.com')).toBe(true);
    expect(isExampleEmail('hello@example.org')).toBe(false);
    expect(isExampleEmail('hello@sub.example.com')).toBe(false);
    expect(isExampleEmail('no-at-sign')).toBe(false);
    expect(isExampleEmail('a..b@example.com')).toBe(false);
  });
});

describe('검증', () => {
  it('validateContact: 주소는 소문자로 다듬고 언어를 확인한다', () => {
    expect(validateContact({ email: '  Studio.Aster.07@Example.com ', language: 'ja' })).toEqual({
      ok: true,
      value: { email: 'studio.aster.07@example.com', language: 'ja' },
    });
    expect(validateContact({ email: '', language: 'fr' })).toEqual({ ok: false, errors: { email: 'required', language: 'invalid-language' } });
    expect(validateContact({ email: 'someone@example.org', language: 'en' })).toEqual({ ok: false, errors: { email: 'invalid-email' } });
    expect(validateContact(null).ok).toBe(false);
  });
  it('validateDraftEdit: 공백을 다듬고 줄바꿈을 LF 로, 필수·길이', () => {
    expect(validateDraftEdit({ subject: ' Hi ', body: 'Line 1\r\nLine 2 ' })).toEqual({ ok: true, value: { subject: 'Hi', body: 'Line 1\nLine 2' } });
    expect(validateDraftEdit({ subject: '', body: 'x'.repeat(2001) })).toEqual({ ok: false, errors: { subject: 'required', body: 'too-long' } });
  });
  it('validateSettings: dryRun 은 boolean, 한도는 1~20 정수', () => {
    expect(validateSettings({ dryRun: false, dailyCap: 3 })).toEqual({ ok: true, value: { dryRun: false, dailyCap: 3 } });
    expect(validateSettings({ dryRun: 'no', dailyCap: 0 })).toEqual({ ok: false, errors: { dryRun: 'invalid', dailyCap: 'out-of-range' } });
    expect(validateSettings({ dryRun: true, dailyCap: 2.5 }).ok).toBe(false);
  });
});

describe('발송 큐 계산', () => {
  it('sentOn·capLeft·sendQueue(승인 순서)', () => {
    const sends: SendLog[] = [
      { leadId: 'cand-001', date: '2026-06-30', attempt: 1, outcome: 'delivered' },
      { leadId: 'cand-002', date: '2026-06-29', attempt: 1, outcome: 'soft-bounce' },
    ];
    expect(sentOn(sends, '2026-06-30')).toBe(1);
    expect(capLeft({ sends, today: '2026-06-30', settings: { dryRun: false, dailyCap: 3 } })).toBe(2);
    expect(capLeft({ sends, today: '2026-06-30', settings: { dryRun: false, dailyCap: 1 } })).toBe(0);
    const q = sendQueue([
      makeLead({ id: 'cand-003', status: 'approved', approvedSeq: 2 }),
      makeLead({ id: 'cand-001', status: 'drafted' }),
      makeLead({ id: 'cand-002', status: 'approved', approvedSeq: 1 }),
    ]);
    expect(q.map((l) => l.id)).toEqual(['cand-002', 'cand-003']);
  });
  it('nothingToSend: 보낼 것이 없는 실행의 이유(대기열 비어 있음 / 오늘 한도 도달)', () => {
    const q = { dryRun: false, planned: [] as string[], delivered: 0, bounced: 0, capLeft: 0, waiting: 0 };
    expect(nothingToSend(q)).toBe('empty-queue');
    expect(nothingToSend({ ...q, capLeft: 5 })).toBe('empty-queue');
    expect(nothingToSend({ ...q, waiting: 2 })).toBe('daily-cap');
    expect(nothingToSend({ ...q, planned: ['cand-001'], waiting: 1, capLeft: 4 })).toBeNull();
  });
  it('canDraft: 초안 대기·작성됨 + 연락처', () => {
    expect(canDraft(makeLead())).toBe(true);
    expect(canDraft(makeLead({ contact: null }))).toBe(false);
    expect(canDraft(makeLead({ status: 'approved' }))).toBe(false);
  });
});

describe('목록', () => {
  it('countByStatus 는 모든 상태 키, filterLeads 는 상태·이름·주소', () => {
    const leads = [
      makeLead({ id: 'cand-001', name: 'Studio Pebble-33' }),
      makeLead({ id: 'cand-002', name: 'Studio Quill-12', status: 'excluded', contact: null }),
    ];
    const c = countByStatus(leads);
    expect(Object.keys(c)).toEqual([...STATUSES]);
    expect([c.ready, c.excluded, c.sent]).toEqual([1, 1, 0]);
    expect(filterLeads(leads, { status: 'excluded', query: '' }).map((l) => l.id)).toEqual(['cand-002']);
    expect(filterLeads(leads, { status: 'all', query: 'QUILL' }).map((l) => l.id)).toEqual(['cand-002']);
    expect(filterLeads(leads, { status: 'all', query: 'pebble.33' }).map((l) => l.id)).toEqual(['cand-001']);
  });
  it('CSV 머리글 순서', () => {
    expect(toCsv([makeLead()], LEAD_CSV_COLUMNS).split('\r\n')[0]).toBe(
      'id,name,source,region,language,content_type,status,email,match_partner,match_score,send_attempts,last_bounce,updated_at',
    );
  });
});
