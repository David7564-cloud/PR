import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { findManifests, stripBom } from './build';
import { CATEGORIES, PLACEHOLDER, PROJECT_TYPES, type Category, type ProjectType } from './schema';

export const CATEGORY_DIRS: Record<Category, string> = {
  analytics: 'analytics',
  monitoring: 'monitoring',
  'ai-agents': 'ai-agents',
  'web-apps': 'web-apps',
  'ai-workflow': 'automation',
  'business-ops': 'automation',
  'content-automation': 'automation',
  'dev-productivity': 'automation',
};

const PENDING = PLACEHOLDER;

/** Windows 에서 폴더 이름으로 쓸 수 없는 예약 이름. */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

export function manifestTemplate(id: string, category: Category, type: ProjectType): Record<string, unknown> {
  return {
    id,
    type,
    category,
    ...(type === 'live-demo' ? { route: `/demo/${id}` } : {}),
    title: { ko: id, en: id },
    summary: PENDING,
    problem: PENDING,
    solution: PENDING,
    features: [{ id: 'feature-1', kind: 'simulated', label: PENDING }],
    automations: [],
    stack: ['React', 'TypeScript'],
    aiUsage: [],
    capabilities: [],
    focusAreas: ['business'],
    status: {
      implementationStatus: type === 'live-demo' ? 'live-demo' : 'design-only',
      demoMode: type === 'live-demo' ? 'synthetic-static' : 'none',
      aiIntegrationMode: 'none',
      productionUsageStatus: 'unknown',
      evidenceType: 'design-doc',
      evidenceReference: PENDING.ko,
      knownLimitations: [PENDING],
    },
    story: {
      context: PENDING,
      decisions: [{ decision: PENDING, why: PENDING }],
      beforeAfter: { before: PENDING, after: PENDING },
      future: [],
    },
    workflow: { input: PENDING, processing: PENDING, agent: PENDING, validation: PENDING, output: PENDING, feedback: PENDING },
    contribution: { problem: [], requirements: [], design: [], rules: [], aiAssisted: [], verification: [], rebuild: [], unverified: [] },
    lessons: [],
    gate: {
      registered: true, permission: false, securityScan: false, generalized: false, reimplemented: false,
      syntheticData: false, demo: false, listed: false, tested: false, publishApproved: false,
    },
  };
}

const CHECKLIST = `# 등록 체크리스트

manifest.json 의 gate 값과 함께 갱신한다. publishApproved 를 제외한 모든 단계가 true 여야 공개 빌드에 포함된다.

- [x] registered — 프로젝트 등록
- [ ] permission — 공개 권한 확인 (사용자 확인 필수)
- [ ] securityScan — 원본 위험 평가 + 금칙어 목록 보강
- [ ] generalized — 일반 비즈니스 문제로 재정의
- [ ] reimplemented — 원본 코드 참조 없이 독립 재구현
- [ ] syntheticData — 합성 데이터 생성기 연결
- [ ] demo — 데모 화면 구현
- [ ] listed — manifest 내용(ko/en) 완성
- [ ] tested — 단위·E2E·security-check 통과
- [ ] publishApproved — 사용자 최종 공개 승인
`;

export interface ScaffoldOptions { cwd: string; id: string; category: Category; type: ProjectType }

/** projects/ 아래에서 이미 쓰는 id 의 manifest 상대 경로. 읽을 수 없는 manifest 는 무시한다(빌드가 따로 보고). */
function existingIdPath(projectsDir: string, cwd: string, id: string): string | null {
  for (const file of findManifests(projectsDir)) {
    try {
      const json: unknown = JSON.parse(stripBom(readFileSync(file, 'utf8')));
      if (typeof json === 'object' && json !== null && (json as { id?: unknown }).id === id) return relative(cwd, file).split(sep).join('/');
    } catch {
      // 손상된 manifest 는 build-registry 가 보고한다.
    }
  }
  return null;
}

export function scaffoldProject(opts: ScaffoldOptions): string {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(opts.id)) throw new Error(`잘못된 id: ${opts.id}`);
  if (WINDOWS_RESERVED.test(opts.id)) throw new Error(`Windows 예약 이름은 id 로 쓸 수 없습니다: ${opts.id}`);
  if (!(CATEGORIES as readonly string[]).includes(opts.category)) throw new Error(`알 수 없는 category: ${opts.category}`);
  if (!(PROJECT_TYPES as readonly string[]).includes(opts.type)) throw new Error(`알 수 없는 type: ${opts.type}`);
  const taken = existingIdPath(join(opts.cwd, 'projects'), opts.cwd, opts.id);
  if (taken !== null) throw new Error(`이미 존재하는 id 입니다: ${opts.id} (${taken})`);
  const group = opts.type === 'case-study' ? 'case-studies' : CATEGORY_DIRS[opts.category];
  const dir = join(opts.cwd, 'projects', group, opts.id);
  if (existsSync(dir)) throw new Error(`이미 존재합니다: projects/${group}/${opts.id}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify(manifestTemplate(opts.id, opts.category, opts.type), null, 2)}\n`);
  writeFileSync(join(dir, 'CHECKLIST.md'), CHECKLIST);
  return dir;
}
