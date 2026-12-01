/**
 * zod 에 의존하지 않는 레지스트리 상수. 브라우저 번들은 이 모듈만 값으로 가져와,
 * 검증 라이브러리(zod)가 앱 번들에 섞이지 않게 한다. schema.ts 가 그대로 재수출한다.
 */
export const CATEGORIES = ['ai-workflow', 'analytics', 'monitoring', 'business-ops', 'ai-agents', 'web-apps', 'content-automation', 'dev-productivity'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CAPABILITIES = [
  'problem-definition', 'requirements', 'prompt-design', 'agent-use', 'multi-agent', 'process-automation',
  'data-processing', 'api-design', 'workflow-design', 'test-automation', 'ops-design', 'security',
] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const PROJECT_TYPES = ['live-demo', 'case-study'] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

/** 스캐폴드가 채우는 자리표시자. 공개 빌드에 남아 있으면 레지스트리 빌드가 실패한다. */
export const PLACEHOLDER = { ko: '(작성 필요)', en: '(to be written)' } as const;

export const GATE_KEYS = [
  'registered', 'permission', 'securityScan', 'generalized', 'reimplemented',
  'syntheticData', 'demo', 'listed', 'tested', 'publishApproved',
] as const;
export type GateKey = (typeof GATE_KEYS)[number];
