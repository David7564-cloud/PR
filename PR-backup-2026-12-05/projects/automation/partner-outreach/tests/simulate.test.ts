import { describe, expect, it } from 'vitest';
import { queueShouldFail, sendOutcome, willReply } from '../simulate';

const ids = Array.from({ length: 200 }, (_, i) => `cand-${String(i + 1).padStart(3, '0')}`);
const mail = (id: string) => `${id.replace(/-/g, '.')}@example.com`;

describe('sendOutcome', () => {
  it('결정적', () => {
    expect(sendOutcome(42, 'normal', 'cand-001', mail('cand-001'), 1)).toBe(sendOutcome(42, 'normal', 'cand-001', mail('cand-001'), 1));
  });
  it('정상: 대부분 전달, 일시·영구 반송이 섞이고 2차 시도에는 일시 반송이 없다', () => {
    const first = ids.map((id) => sendOutcome(42, 'normal', id, mail(id), 1));
    expect(first.filter((o) => o === 'delivered').length / ids.length).toBeGreaterThan(0.7);
    expect(first).toContain('soft-bounce');
    expect(first).toContain('hard-bounce');
    expect(ids.map((id) => sendOutcome(42, 'normal', id, mail(id), 2))).not.toContain('soft-bounce');
  });
  it('오류: 1차 시도는 모두 반송, 영구 반송 여부는 시도와 무관', () => {
    for (const id of ids.slice(0, 40)) {
      const a1 = sendOutcome(42, 'error', id, mail(id), 1);
      const a2 = sendOutcome(42, 'error', id, mail(id), 2);
      expect(a1, id).not.toBe('delivered');
      expect(a2, id).not.toBe('soft-bounce');
      expect(a1 === 'hard-bounce', id).toBe(a2 === 'hard-bounce');
    }
  });
  it('같은 후보라도 주소가 바뀌면 새 결과를 뽑는다(고친 주소가 같은 영구 반송을 반복하지 않음)', () => {
    const hard = ids.filter((id) => sendOutcome(42, 'normal', id, mail(id), 1) === 'hard-bounce');
    expect(hard.length).toBeGreaterThan(0);
    for (const id of hard) {
      const fresh = Array.from({ length: 10 }, (_, n) => sendOutcome(42, 'normal', id, `fixed.${n}@example.com`, 1));
      expect(fresh, id).toContain('delivered');
    }
  });
});

describe('willReply·queueShouldFail', () => {
  it('회신 비율은 대략 35%이고 결정적', () => {
    const rate = ids.filter((id) => willReply(42, id)).length / ids.length;
    expect(rate).toBeGreaterThan(0.2);
    expect(rate).toBeLessThan(0.5);
    expect(willReply(42, 'cand-001')).toBe(willReply(42, 'cand-001'));
  });
  it('오류 시나리오: 모든 실행의 1차 시도, 3번째 실행의 모든 시도가 실패', () => {
    expect(queueShouldFail('normal', 3, 1)).toBe(false);
    expect(queueShouldFail('error', 1, 1)).toBe(true);
    expect(queueShouldFail('error', 1, 2)).toBe(false);
    expect(queueShouldFail('error', 3, 2)).toBe(true);
    expect(queueShouldFail('error', 3, 3)).toBe(true);
  });
});
