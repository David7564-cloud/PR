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

/** Projects 필터의 업무 영역(화면 필터 순서). 화면 순서와 같다. */
export const FOCUS_AREAS = ['business', 'automation', 'data-analytics', 'ai-agent', 'product-service', 'quality-assurance'] as const;
export type FocusArea = (typeof FOCUS_AREAS)[number];

export const IMPLEMENTATION_STATUSES = ['live-demo', 'design-only', 'in-development'] as const;
export const DEMO_MODES = ['synthetic-static', 'none'] as const;
export const AI_INTEGRATION_MODES = ['mock-llm', 'rule-based', 'none', 'real-llm'] as const;
/** 원본(실제 업무 도구)의 운영 사용 표기. self-reported = 본인 진술, 근거 비공개(사용자 결정 2026-12-01). */
export const PRODUCTION_USAGE = ['self-reported', 'sample-only', 'not-used', 'unknown'] as const;
export const EVIDENCE_TYPES = ['automated-tests', 'live-demo', 'design-doc', 'self-reported'] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

/** My Contribution 8항목(화면·문서 공통). 화면·문서 순서. */
export const CONTRIBUTION_KEYS = ['problem', 'requirements', 'design', 'rules', 'aiAssisted', 'verification', 'rebuild', 'unverified'] as const;
export type ContributionKey = (typeof CONTRIBUTION_KEYS)[number];
/** 본인이 직접 한 일로 묶는 키(이력서 문구 "직접 한 일"). */
export const OWN_CONTRIBUTION_KEYS = ['problem', 'requirements', 'design', 'rules', 'verification'] as const;

/** 라우트와 겹쳐 프로젝트 id 로 쓸 수 없는 값(`#/projects/demos`). */
export const RESERVED_IDS = ['demos'] as const;
