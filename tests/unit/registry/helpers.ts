const L = (s: string) => ({ ko: `${s} (ko)`, en: `${s} (en)` });

export function makeManifest(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'sample-demo',
    type: 'live-demo',
    category: 'analytics',
    route: '/demo/sample-demo',
    title: L('Sample'),
    summary: L('Summary'),
    problem: L('Problem'),
    solution: L('Solution'),
    features: [
      { id: 'f-live', kind: 'live', label: L('Live feature') },
      { id: 'f-sim', kind: 'simulated', label: L('Simulated feature') },
    ],
    automations: ['f-live'],
    stack: ['React', 'TypeScript'],
    aiUsage: [{ origin: 'added', text: L('AI') }],
    capabilities: ['data-processing'],
    workflow: { input: L('in'), processing: L('proc'), agent: L('agent'), validation: L('val'), output: L('out'), feedback: L('fb') },
    contribution: { problem: [L('problem')], design: [L('design')], aiAssisted: [L('ai')], rebuild: [L('added')] },
    gate: {
      registered: true, permission: true, securityScan: true, generalized: true, reimplemented: true,
      syntheticData: true, demo: true, listed: true, tested: true, publishApproved: false,
    },
    ...over,
  };
}

export const STATUS = {
  implementationStatus: 'live-demo', demoMode: 'synthetic-static', aiIntegrationMode: 'mock-llm',
  productionUsageStatus: 'self-reported', evidenceType: 'automated-tests', evidenceReference: 'tests/e2e/sample-demo.spec.ts',
  knownLimitations: [L('Limit')],
};
export const STORY = {
  context: L('Context'),
  decisions: [{ decision: L('Decision'), why: L('Why'), alternatives: L('Alt') }],
  beforeAfter: { before: L('Before'), after: L('After') },
  future: [L('Next')],
};
/** 공개 대상(ready)이 갖춰야 할 개편 필드를 모두 채운 덮어쓰기 값. */
export const COMPLETE = { focusAreas: ['automation'], status: STATUS, story: STORY, tests: { unit: 1, e2e: 1, updated: '2026-12-01' } };
/** 최소 조건을 채운 사례(caseStudy). */
export const CASE = {
  situation: [{ text: L('Situation'), source: 'original' }],
  task: [{ text: L('Task'), source: 'original' }],
  decisions: [
    { decision: L('Decision A'), why: L('Why A'), source: 'original', alternatives: [{ option: L('Option'), cons: L('Cons') }] },
    { decision: L('Decision B'), why: L('Why B'), source: 'rebuild', alternatives: [] },
  ],
  actions: [
    { who: 'me', text: L('Me'), source: 'original' },
    { who: 'ai', text: L('AI'), source: 'original' },
  ],
  result: { metricIds: [], notes: [] },
  errors: [{ problem: L('P'), cause: L('C'), fix: L('F'), verification: L('V'), source: 'rebuild' }],
  learning: [{ text: L('Learning'), source: 'rebuild' }],
};
