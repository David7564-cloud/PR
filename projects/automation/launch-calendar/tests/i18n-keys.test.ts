import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/en.json';
import ko from '@shared/i18n/ko.json';
import { GENRES, REGIONS } from '@synthetic/names';
import { AGE_RATINGS, CARD_SOURCES, COLLABS, EDITABLE, GRADES, KINDS, SUPPORTS } from '../domain';

// 검증·API 가 돌려주는 코드마다 화면 문구가 있어야 한다(코드가 늘면 여기 목록도 늘린다).
const FIELD_ERRORS = ['required', 'too-long', 'invalid-date', 'invalid-value', 'too-many', 'unknown-field', 'duplicate', 'after-date'];
const EXTRACT_FAILURES = ['no-title', 'no-date', 'invalid-date', 'invalid-output'];
const ERROR_CODES = ['SIMULATED_TIMEOUT', 'SIMULATED_FAILURE', 'VALIDATION', 'NOT_FOUND', 'INVALID_STATE', 'INVALID_OUTPUT', 'LIMIT', 'other'];
const GROUPS: Record<string, readonly string[]> = {
  kinds: KINDS, collabs: COLLABS, sources: CARD_SOURCES, supports: SUPPORTS, grades: GRADES, ageRatings: AGE_RATINGS, contentTypes: GENRES, countries: REGIONS,
  fields: [...EDITABLE, 'dday', 'updatedAt'],
};

describe('launchCalendar 사전', () => {
  for (const [name, dict] of [['ko', ko], ['en', en]] as const) {
    it(`${name}: 입력 오류·API 오류 코드·값 이름표가 모두 있다`, () => {
      const lc = dict.launchCalendar as unknown as Record<string, Record<string, string>>;
      for (const k of FIELD_ERRORS) expect(lc.errors[k], k).toBeTruthy();
      for (const k of ERROR_CODES) expect(lc.errorCodes[k], k).toBeTruthy();
      for (const k of EXTRACT_FAILURES) expect(lc.extractFail[k], k).toBeTruthy();
      expect(lc.feedAdded).toBeTruthy();
      expect(lc.deletedField).toBeTruthy();
      for (const [group, codes] of Object.entries(GROUPS)) for (const c of codes) expect(lc[group][c], `${group}.${c}`).toBeTruthy();
    });
  }
});
