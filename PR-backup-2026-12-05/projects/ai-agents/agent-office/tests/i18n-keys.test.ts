import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/en.json';
import ko from '@shared/i18n/ko.json';
import { ROLES, SAMPLE_KEYS, TOOLS } from '../domain';

// 핸들러·검증이 돌려주는 코드마다 화면 문구가 있어야 한다(코드가 늘면 여기 목록도 늘린다).
const INSTRUCTION_ERRORS = ['required', 'too-short', 'too-long'];
const PLAN_EDIT_ERRORS = ['no-steps', 'unknown-project', 'unknown-step'];
const ERROR_CODES = ['SIMULATED_TIMEOUT', 'SIMULATED_FAILURE', 'SIMULATED_TOOL_ERROR', 'VALIDATION', 'NOT_FOUND', 'INVALID_STATE', 'other'];
const STEP_STATUSES = ['pending', 'queued', 'running', 'retrying', 'success', 'failed', 'skipped', 'cancelled'];
const TURN_STATUSES = ['no-match', 'planned', 'approved', 'rejected', 'running', 'done', 'failed'];

describe('agentOffice 사전', () => {
  for (const [name, dict] of [['ko', ko], ['en', en]] as const) {
    it(`${name}: 입력 오류·계획 수정 오류·API 오류 코드·상태·역할·도구·예시 문구가 모두 있다`, () => {
      const ao = dict.agentOffice as unknown as {
        errors: Record<string, string>;
        editor: { errors: Record<string, string> };
        errorCodes: Record<string, string>;
        stepStatus: Record<string, string>;
        turnStatus: Record<string, string>;
        roles: Record<string, string>;
        tasks: Record<string, string>;
        tools: Record<string, string>;
        samples: Record<string, string>;
      };
      for (const k of INSTRUCTION_ERRORS) expect(ao.errors[k], k).toBeTruthy();
      for (const k of PLAN_EDIT_ERRORS) expect(ao.editor.errors[k], k).toBeTruthy();
      for (const k of ERROR_CODES) expect(ao.errorCodes[k], k).toBeTruthy();
      for (const k of STEP_STATUSES) expect(ao.stepStatus[k], k).toBeTruthy();
      for (const k of TURN_STATUSES) expect(ao.turnStatus[k], k).toBeTruthy();
      for (const k of ROLES) {
        expect(ao.roles[k], k).toBeTruthy();
        expect(ao.tasks[k], k).toBeTruthy();
      }
      for (const k of TOOLS) expect(ao.tools[k], k).toBeTruthy();
      for (const k of SAMPLE_KEYS) expect(ao.samples[k], k).toBeTruthy();
    });
  }
});
