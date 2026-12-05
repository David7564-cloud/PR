import { describe, expect, it } from 'vitest';
import { lastVerifiedAt } from '@shared/registry/status';

const e = (evidenceType?: string, updated?: string) =>
  ({ status: evidenceType ? { evidenceType } : undefined, tests: updated ? { unit: 1, e2e: 1, updated } : undefined }) as never;

describe('status 도우미', () => {
  it('lastVerifiedAt 은 tests.updated, 없으면 null', () => {
    expect(lastVerifiedAt(e('automated-tests', '2026-11-30'))).toBe('2026-11-30');
    expect(lastVerifiedAt(e('design-doc'))).toBeNull();
  });
});
