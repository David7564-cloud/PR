import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/en.json';
import ko from '@shared/i18n/ko.json';

// 핸들러·추출 규칙이 돌려주는 코드마다 화면 문구가 있어야 한다(코드가 늘면 여기 목록도 늘린다).
const FAILURES = ['no-title', 'no-date', 'invalid-date', 'invalid-output'];
const FIELD_ERRORS = ['required', 'too-long', 'invalid-date', 'invalid-stage', 'invalid-mode'];
const ERROR_CODES = ['SIMULATED_TIMEOUT', 'SIMULATED_FAILURE', 'VALIDATION', 'NOT_FOUND', 'INVALID_STATE', 'DUPLICATE', 'other'];

describe('launchCalendar 사전', () => {
  for (const [name, dict] of [['ko', ko], ['en', en]] as const) {
    it(`${name}: 추출 실패·입력 오류·API 오류 코드 문구가 모두 있다`, () => {
      const lc = dict.launchCalendar as unknown as {
        inbox: { fail: Record<string, string> };
        errors: Record<string, string>;
        errorCodes: Record<string, string>;
      };
      for (const k of FAILURES) expect(lc.inbox.fail[k], k).toBeTruthy();
      for (const k of FIELD_ERRORS) expect(lc.errors[k], k).toBeTruthy();
      for (const k of ERROR_CODES) expect(lc.errorCodes[k], k).toBeTruthy();
    });
  }
});
