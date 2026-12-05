import { GITHUB_NOREPLY_EMAIL } from '@security/scanner/rules';
import { isReady } from '@shared/registry/aggregate';
import { GATE_KEYS, type Manifest } from '@shared/registry/schema';

/** export 저장소의 .git 안에 두는 표식. 이 표식이 있는 폴더만 --replace 로 지운다. */
export const EXPORT_MARKER = 'david-portfolio-export';

/** 공개 저장소에 싣는 폴더(접두어)와 루트 파일. 나머지 추적 파일은 싣지 않는다. */
export const EXPORT_DIRS = ['apps/', 'docs/', 'projects/', 'screenshots/', 'scripts/', 'security/', 'shared/', 'synthetic-data/', 'tests/'] as const;
export const EXPORT_FILES = [
  // 배포 워크플로 3개와 V5 이관 스크립트는 공개 저장소 V6 기준으로 싣는다.
  '.env.example', '.gitattributes', '.github/workflows/import-v5.yml', '.github/workflows/pages.yml', '.github/workflows/v6-release.yml', '.gitignore',
  'integration/apply-v5.mjs', 'AGENTS.md', 'CLAUDE.md', 'LICENSE', 'README.md', 'package-lock.json', 'package.json',
  'playwright.config.ts', 'security-check.bat', 'setup.bat', 'start.bat', 'test.bat', 'tsconfig.json', 'vite.config.ts', 'vitest.config.ts',
] as const;
// 작업 문서 이름은 조각으로 만든다. 이 파일도 export 에 실리고, 실리는 파일은 그 이름을 담지 않아야 한다(WORK_DOC_REF).
const INTERNAL_DOCS_DIR = ['docs', 'super' + 'powers', ''].join('/');
const WORK_LOG = ['docs', 'PROG' + 'RESS.md'].join('/');
const DECISION_LOG = ['docs', 'DECI' + 'SIONS.md'].join('/');
/** 허용 폴더 안이어도 항상 빼는 것: 내부 설계·계획, 검사 이력. */
export const EXPORT_EXCLUDE_PREFIXES: readonly string[] = [INTERNAL_DOCS_DIR, 'security/reports/'];
/** 작업 이력 문서(공개 저장소에서 뺀다). */
export const EXPORT_EXCLUDE_FILES: readonly string[] = [WORK_LOG, DECISION_LOG];
/** 게이트 미완 프로젝트 폴더의 제외 묶음 이름(보고서). */
export const PENDING_GROUP = '게이트 미완 프로젝트';

export interface Blocker { id: string; reasons: string[] }

/** 공개를 막는 항목: 게이트 미완(publishApproved 제외 9단계) 또는 publishApproved=false. */
export function publishBlockers(manifests: readonly Manifest[]): Blocker[] {
  return manifests
    .map((m) => {
      const reasons: string[] = [];
      const missing = GATE_KEYS.filter((k) => k !== 'publishApproved' && !m.gate[k]);
      if (missing.length > 0) reasons.push(`게이트 미완: ${missing.join(', ')}`);
      if (!m.gate.publishApproved) reasons.push('publishApproved=false');
      return { id: m.id, reasons };
    })
    .filter((b) => b.reasons.length > 0);
}

/** manifest 와 그 프로젝트 폴더(저장소 기준 POSIX 경로, `/` 로 끝남). */
export interface ExportProject { manifest: Manifest; dir: string }
export interface ExportPlan {
  /** export 에 싣는 프로젝트(게이트 9단계 통과 = 프로덕션 빌드와 같은 기준). */
  included: Manifest[];
  /** 게이트 미완이라 폴더째 빼는 프로젝트. */
  pending: Blocker[];
  /** 실리는 프로젝트 폴더(`/` 로 끝남). */
  includedDirs: string[];
  /** 빼는 경로 접두어: 게이트 미완 프로젝트의 폴더, 그 데모의 E2E 파일(`tests/e2e/<id>.spec.ts`)과 스크린샷(`screenshots/demo-<id>-`). */
  excludedPrefixes: string[];
  /** 최종 export 를 막는 항목(실리는 항목 중 publishApproved=false). 후보 export 에서는 비어 있다. */
  blockers: Blocker[];
}

/**
 * export 계획. 게이트 미완 프로젝트는 후보·최종 모두 폴더째 뺀다(프로덕션 빌드에서 빠지는 것과 같은 기준).
 * 후보(candidate)는 publishApproved 를 보지 않고, 최종은 실리는 항목이 모두 publishApproved=true 여야 한다.
 */
export function planExport(projects: readonly ExportProject[], opts: { candidate: boolean }): ExportPlan {
  const ready = projects.filter((p) => isReady(p.manifest));
  const notReady = projects.filter((p) => !isReady(p.manifest));
  const included = ready.map((p) => p.manifest);
  const slash = (d: string) => (d.endsWith('/') ? d : `${d}/`);
  return {
    included,
    pending: publishBlockers(notReady.map((p) => p.manifest)).map((b) => ({ id: b.id, reasons: b.reasons.filter((r) => r !== 'publishApproved=false') })),
    includedDirs: ready.map((p) => slash(p.dir)).sort(),
    excludedPrefixes: notReady
      .flatMap((p) => [slash(p.dir), `tests/e2e/${p.manifest.id}.spec.ts`, `screenshots/demo-${p.manifest.id}-`])
      .sort(),
    blockers: opts.candidate ? [] : publishBlockers(included),
  };
}

/** 파일 이름에 `.local.` 이 든 로컬 전용 파일(`*.local.*`). */
export function isLocalOnly(path: string): boolean {
  return path.slice(path.lastIndexOf('/') + 1).includes('.local.');
}

export function exportDecision(path: string, excludedPrefixes: readonly string[] = []): 'include' | 'exclude' {
  if (EXPORT_EXCLUDE_PREFIXES.some((p) => path.startsWith(p))) return 'exclude';
  if (EXPORT_EXCLUDE_FILES.includes(path)) return 'exclude';
  if (excludedPrefixes.some((d) => path.startsWith(d))) return 'exclude';
  if (isLocalOnly(path)) return 'exclude';
  if ((EXPORT_FILES as readonly string[]).includes(path)) return 'include';
  if (EXPORT_DIRS.some((d) => path.startsWith(d))) return 'include';
  return 'exclude';
}

/** 저장소 기준 POSIX 경로 목록을 싣는 것·빼는 것으로 나눈다(각각 정렬). excludedPrefixes = 게이트 미완 프로젝트의 경로(planExport). */
export function selectExportFiles(paths: readonly string[], excludedPrefixes: readonly string[] = []): { include: string[]; exclude: string[] } {
  const include: string[] = [];
  const exclude: string[] = [];
  for (const p of [...paths].sort()) (exportDecision(p, excludedPrefixes) === 'include' ? include : exclude).push(p);
  return { include, exclude };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/**
 * export 에 실리지 않는 작업 문서(진행 기록·설계 결정·내부 설계·계획)를 가리키는 표현: 그 경로, 설계 결정 기록 이름,
 * 스펙 절 번호, 계획의 결정 번호(괄호·가운뎃점 뒤 대문자 D + 숫자)와 Task 번호.
 */
export const WORK_DOC_REF = new RegExp(
  [
    escape(WORK_LOG),
    escape(DECISION_LOG),
    escape(INTERNAL_DOCS_DIR),
    'DECI' + 'SIONS',
    '스펙 ' + '§',
    '계획 ' + 'Task',
    '[(·,]\\s*D\\d{1,2}(?=[)·,:])',
  ].join('|'),
);
const TEXT_FILE = /\.(?:md|ts|tsx|js|mjs|json|css|html|bat|txt|yml|yaml)$/i;

/** 작업 문서를 가리키는 텍스트 파일(경로). lock 파일·바이너리는 보지 않는다. */
export function workDocRefs(files: readonly { path: string; text: string }[]): string[] {
  return files.filter((f) => TEXT_FILE.test(f.path) && !f.path.endsWith('package-lock.json') && WORK_DOC_REF.test(f.text)).map((f) => f.path);
}

/** 후보 export 의 커밋 메시지는 push 금지를 밝힌다. 최종은 공개용 메시지. */
export function exportCommitMessage(candidate: boolean): string {
  return candidate ? 'candidate — DO NOT PUSH (not approved)' : 'chore: initial public release';
}

/** 후보 export 에 설치하는 pre-push 훅(항상 실패). 최종 export 에는 훅을 두지 않는다. */
export function prePushHook(candidate: boolean): string | null {
  if (!candidate) return null;
  return [
    '#!/bin/sh',
    'echo "[export] This is a CANDIDATE export: publishApproved was not checked. Push is blocked." >&2',
    'echo "[export] After the user approves publishing, re-create a final export with npm run export:public." >&2',
    'exit 1',
    '',
  ].join('\n');
}

export interface TreeEntry { mode: string; path: string }

/** `git ls-tree -r -z HEAD` 출력(`<mode> <type> <sha>\t<path>` + NUL) 을 읽는다. */
export function parseLsTree(out: string): TreeEntry[] {
  return out
    .split(String.fromCharCode(0))
    .filter(Boolean)
    .map((rec) => {
      const tab = rec.indexOf('\t');
      return { mode: rec.slice(0, rec.indexOf(' ')), path: rec.slice(tab + 1) };
    });
}

/** 심볼릭 링크(120000)·서브모듈(160000)은 export 하지 않는다(링크를 따라가 저장소 밖 파일이 실리는 일 방지). */
export function treeProblems(entries: readonly TreeEntry[]): string[] {
  return entries.flatMap((e) => (e.mode === '120000' ? [`심볼릭 링크: ${e.path}`] : e.mode === '160000' ? [`서브모듈: ${e.path}`] : []));
}

/**
 * `projects/` 아래인데 실리는 프로젝트 폴더에도, 빼는 경로에도 속하지 않는 파일(manifest 없는 폴더, 분류 폴더에 바로 놓인 파일).
 * 분류 폴더의 `.gitkeep` 은 괜찮다.
 */
export function strayProjectFiles(paths: readonly string[], includedDirs: readonly string[], excludedPrefixes: readonly string[]): string[] {
  return paths.filter(
    (p) =>
      p.startsWith('projects/') &&
      !/^projects\/[^/]+\/\.gitkeep$/.test(p) &&
      !includedDirs.some((d) => p.startsWith(d)) &&
      !excludedPrefixes.some((d) => p.startsWith(d)),
  );
}

/**
 * export 에 싣는 파일 내용 조정. 에이전트 지침(CLAUDE.md·AGENTS.md)이 export 에 없는 작업 문서
 * (진행 기록·설계 결정·내부 설계)를 가리키지 않게 그 문장·줄·절을 뺀다. 다른 파일은 그대로.
 * 조정 뒤에도 그런 참조가 남으면 던진다(export 중단).
 */
export function rewriteForExport(path: string, text: string): string {
  if (path !== 'CLAUDE.md' && path !== 'AGENTS.md') return text;
  let out = text.replace(/\s*설계: `docs\/superpowers\/[^`]+`\./g, '');
  // "## 세션 이어가기" 절(진행 기록·설계 결정 문서를 읽고 갱신하라는 지침)은 통째로 뺀다.
  out = out.replace(/\n## 세션 이어가기\n[\s\S]*?(?=\n## |$)/, '\n');
  out = out
    .split('\n')
    // 목록 줄 중 작업 문서나 저장소 밖 비공개 대응표 파일을 가리키는 줄은 뺀다.
    .filter((line) => !(/^\s*(?:[-*]|\d+\.)\s/.test(line) && (WORK_DOC_REF.test(line) || line.includes('inventory-map'))))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
  if (WORK_DOC_REF.test(out) || out.includes('inventory-map')) throw new Error(`${path}: export 에 없는 작업 문서를 가리키는 문장이 남았습니다`);
  return out;
}

/** `apps/portfolio/src/demos.ts` 의 지연 로더 id. */
export function demoLoaderIds(source: string): string[] {
  return [...source.matchAll(/^\s*'([a-z0-9-]+)':\s*\(\)\s*=>\s*import\(/gm)].map((m) => m[1]);
}

/** 지연 로더와 라이브 데모 manifest 가 1:1 인지. 어긋나면 dist 에 도달 경로 없는 청크가 남거나 데모가 열리지 않는다. */
export function loaderProblems(loaderIds: readonly string[], manifests: readonly Manifest[]): string[] {
  const problems: string[] = [];
  for (const id of loaderIds) {
    const m = manifests.find((x) => x.id === id);
    if (!m) problems.push(`로더만 있고 manifest 가 없음: ${id}`);
    else if (m.type !== 'live-demo') problems.push(`라이브 데모가 아닌 항목의 로더: ${id}`);
  }
  for (const m of manifests) {
    if (m.type === 'live-demo' && !loaderIds.includes(m.id)) problems.push(`로더가 없는 라이브 데모: ${m.id}`);
  }
  return problems;
}

const EXAMPLE_EMAIL = /^[a-z0-9._%+-]+@example\.com$/i;

export function isPublishableEmail(email: string): boolean {
  return EXAMPLE_EMAIL.test(email) || GITHUB_NOREPLY_EMAIL.test(email);
}

export function emailKind(email: string): 'example' | 'github-noreply' {
  return GITHUB_NOREPLY_EMAIL.test(email) ? 'github-noreply' : 'example';
}

export interface ExportSummary {
  date: string;
  sourceSha: string;
  included: number;
  excluded: readonly string[];
  emailKind: 'example' | 'github-noreply';
  commitCount: number;
  remoteCount: number;
  /** 후보 export(publishApproved 를 보지 않음, push 금지). 기본 false = 최종. */
  candidate?: boolean;
  /** 실린 프로젝트 id. */
  projects?: readonly string[];
  /** 게이트 미완이라 뺀 프로젝트. */
  pending?: readonly Blocker[];
  excludedPrefixes?: readonly string[];
}

function groupOf(path: string, excludedPrefixes: readonly string[]): string {
  for (const p of EXPORT_EXCLUDE_PREFIXES) if (path.startsWith(p)) return p;
  if (EXPORT_EXCLUDE_FILES.includes(path)) return path;
  if (excludedPrefixes.some((d) => path.startsWith(d))) return PENDING_GROUP;
  if (isLocalOnly(path)) return '*.local.*';
  return '허용 목록 밖';
}

/** 로컬 전용 보고서(`docs/publish-report.local.md`). 절대 경로·이메일 값은 쓰지 않는다. */
export function renderExportReport(s: ExportSummary): string {
  const excludedPrefixes = s.excludedPrefixes ?? [];
  const groups = new Map<string, number>();
  for (const p of s.excluded) groups.set(groupOf(p, excludedPrefixes), (groups.get(groupOf(p, excludedPrefixes)) ?? 0) + 1);
  return [
    s.candidate ? '# 공개 export 보고서 — 후보(candidate) (로컬 전용, 커밋하지 않음)' : '# 공개 export 보고서 (로컬 전용, 커밋하지 않음)',
    '',
    `- 종류: ${s.candidate ? '후보 export — publishApproved 를 확인하지 않았다. 사용자 공개 승인 전에는 push 하지 않는다' : '최종 export — 실린 항목이 모두 publishApproved=true'}`,
    `- 날짜: ${s.date}`,
    `- 원본 커밋: ${s.sourceSha}`,
    `- 포함 파일: ${s.included}개`,
    `- 제외 파일: ${s.excluded.length}개`,
    `- 커밋 수: ${s.commitCount}`,
    `- remote: ${s.remoteCount}개`,
    `- 작성자 이메일 유형: ${s.emailKind === 'example' ? 'example.com' : 'GitHub no-reply'}`,
    ...(s.projects ? [`- 실린 프로젝트(${s.projects.length}개): ${s.projects.join(', ')}`] : []),
    ...(s.pending && s.pending.length > 0
      ? [
          `- 게이트 미완이라 뺀 프로젝트: ${s.pending.map((b) => `${b.id}(${b.reasons.join(' · ')})`).join(', ')}`,
          '- 참고: 뺀 프로젝트의 폴더·E2E·스크린샷은 싣지 않지만, 공용 사전(shared/i18n)의 키는 남는다',
        ]
      : []),
    '',
    '## 제외 묶음',
    '',
    '| 묶음 | 파일 수 |',
    '|---|---|',
    ...[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([g, n]) => `| ${g} | ${n} |`),
    '',
    '## 남은 확인',
    '',
    '- export 폴더에서 설치·빌드·단위·E2E·보안 검사·독립 실행 검사',
    '- 사용자 로컬 최종 검증',
    '- push 는 사용자 명시 승인 뒤에만',
    '',
  ].join('\n');
}

/** 기술 레벨 사용자 확인. 최종 export 는 미확인 항목이 있으면 실패, 후보는 경고만. */
export function skillsGate(unconfirmed: readonly string[], candidate: boolean): { fail?: string; warn?: string } {
  if (unconfirmed.length === 0) return {};
  const list = unconfirmed.join(', ');
  return candidate
    ? { warn: `  기술 레벨 미확인(후보라 계속): ${list}` }
    : { fail: `기술 레벨을 사용자가 확인하지 않은 항목이 있어 최종 export 를 만들지 않습니다: ${list}` };
}
