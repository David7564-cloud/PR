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
    contribution: { me: [L('me')], ai: [L('ai')], addedForPortfolio: [L('added')] },
    gate: {
      registered: true, permission: true, securityScan: true, generalized: true, reimplemented: true,
      syntheticData: true, demo: true, listed: true, tested: true, publishApproved: false,
    },
    ...over,
  };
}
