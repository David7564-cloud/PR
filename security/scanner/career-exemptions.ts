import { approvedCareerFields, employerNames } from './public-career';
import type { ExemptionScope } from './exemptions';

const approvedValues = (['ko', 'en'] as const).flatMap((lang) => Object.values(approvedCareerFields(lang)));
const bareNames = employerNames.map((value) => ({ value, redacted: ' ' }));

/**
 * Where the reviewed public career labels may appear (user decision 2026-12-05).
 * Profile data and build output: only the exact reviewed phrases.
 * The exemption's own definition, its tests and the one-off migration script that wrote
 * the labels: the bare employer names they list.
 */
export const careerExemptionScopes: ExemptionScope[] = [
  { files: ['shared/content/profile.json'], prefixes: ['dist/assets/'], phrases: approvedValues },
  {
    files: [
      'security/scanner/public-career.ts',
      'tests/unit/security/public-career.test.ts',
      'tests/e2e/public-career-scope.spec.ts',
      'integration/apply-v5.mjs',
    ],
    phrases: bareNames,
  },
];
