import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseManifest, type Manifest } from '@shared/registry/schema';
import {
  demoLoaderIds,
  emailKind,
  EXPORT_DIRS,
  EXPORT_FILES,
  isPublishableEmail,
  exportCommitMessage,
  loaderProblems,
  parseLsTree,
  planExport,
  prePushHook,
  publishBlockers,
  renderExportReport,
  rewriteForExport,
  selectExportFiles,
  skillsGate,
  strayProjectFiles,
  treeProblems,
  WORK_DOC_REF,
  workDocRefs,
} from '../../../scripts/lib/publish';
import { unconfirmedSkills } from '@shared/content/skills';
import { makeManifest } from '../registry/helpers';

const m = (over: Record<string, unknown>): Manifest => {
  const r = parseManifest(makeManifest(over));
  if (!r.ok) throw new Error(r.errors.join());
  return r.manifest;
};
const approvedGate = { ...(makeManifest().gate as Record<string, boolean>), publishApproved: true };
// 작업 문서 이름은 조각으로 만든다(이 파일도 export 에 실리고, 실리는 파일은 그 이름을 담지 않아야 한다).
const PROG = ['docs', 'PROG' + 'RESS.md'].join('/');
const DECI = ['docs', 'DECI' + 'SIONS.md'].join('/');
const SUPER = ['docs', 'super' + 'powers', ''].join('/');

describe('publishBlockers (공개 승인 가드)', () => {
  it('모두 ready 이고 publishApproved 면 막지 않는다', () => {
    expect(publishBlockers([m({ gate: approvedGate })])).toEqual([]);
  });
  it('publishApproved=false 가 하나라도 있으면 그 항목을 알린다', () => {
    expect(publishBlockers([m({ gate: approvedGate }), m({ id: 'b-demo', route: '/demo/b-demo' })])).toEqual([
      { id: 'b-demo', reasons: ['publishApproved=false'] },
    ]);
  });
  it('게이트 미완이면 빠진 게이트 이름을 함께 알린다', () => {
    const gate = { ...approvedGate, permission: false, tested: false };
    expect(publishBlockers([m({ gate })])).toEqual([{ id: 'sample-demo', reasons: ['게이트 미완: permission, tested'] }]);
  });
});

describe('selectExportFiles (허용 목록)', () => {
  it('허용 목록만 싣고 내부 문서·검사 이력·작업 이력·로컬 파일·목록 밖 파일은 뺀다', () => {
    const { include, exclude } = selectExportFiles([
      'README.md',
      'package.json',
      'apps/portfolio/src/App.tsx',
      'docs/architecture.md',
      `${SUPER}plans/x.md`,
      `${SUPER}specs/y.md`,
      'security/reports/2026-11-30.md',
      'security/README.md',
      PROG,
      DECI,
      'notes.local.md',
      'shared/a/b.local.json',
      'screenshots/home-dark-ko.png',
      'random-top-level.txt',
      '.claude/settings.json',
    ]);
    expect(include).toEqual(['README.md', 'apps/portfolio/src/App.tsx', 'docs/architecture.md', 'package.json', 'screenshots/home-dark-ko.png', 'security/README.md']);
    expect(exclude).toEqual([
      '.claude/settings.json',
      DECI,
      PROG,
      `${SUPER}plans/x.md`,
      `${SUPER}specs/y.md`,
      'notes.local.md',
      'random-top-level.txt',
      'security/reports/2026-11-30.md',
      'shared/a/b.local.json',
    ]);
  });
});

describe('Pages 배포 워크플로', () => {
  it('공개 저장소의 워크플로 3개만 싣고 .github 의 다른 파일은 뺀다', () => {
    const workflows = ['.github/workflows/import-v5.yml', '.github/workflows/pages.yml', '.github/workflows/v6-release.yml'];
    const { include, exclude } = selectExportFiles([...workflows, '.github/workflows/other.yml', '.github/CODEOWNERS']);
    expect(include).toEqual(workflows);
    expect(exclude).toEqual(['.github/CODEOWNERS', '.github/workflows/other.yml']);
  });
  it('V5 이관 스크립트는 싣고 integration 의 다른 파일은 뺀다', () => {
    const { include, exclude } = selectExportFiles(['integration/apply-v5.mjs', 'integration/other.mjs']);
    expect(include).toEqual(['integration/apply-v5.mjs']);
    expect(exclude).toEqual(['integration/other.mjs']);
  });
  it('수동 배포도 동일한 보안 검증을 거치고 dist 만 배포한다', () => {
    const yml = readFileSync('.github/workflows/pages.yml', 'utf8');
    const release = readFileSync('.github/workflows/v6-release.yml', 'utf8');
    expect(yml).toContain('uses: ./.github/workflows/v6-release.yml');
    expect(yml).toContain('secrets: inherit');
    expect(yml).not.toContain('actions/deploy-pages');
    expect(release).toMatch(/npm run build/);
    expect(release).toMatch(/path: dist/);
    expect(release).toContain('Required private security tests (release gate)');
    expect(release).toContain('needs: build');
    expect(release).toContain('exit 1');
  });
});

describe('데모 로더 검사', () => {
  it('demos.ts 의 지연 로더 id 를 읽는다', () => {
    const src = "export const demoLoaders = {\n  'a-demo': () => import('x'),\n  'b-demo': () => import('y'),\n};";
    expect(demoLoaderIds(src)).toEqual(['a-demo', 'b-demo']);
    expect(demoLoaderIds(readFileSync('apps/portfolio/src/demos.ts', 'utf8'))).toContain('launch-calendar');
  });
  it('로더와 라이브 데모가 1:1 이어야 한다', () => {
    const demo = m({ id: 'a-demo', route: '/demo/a-demo' });
    const kase = m({ id: 'c-case', type: 'case-study', route: undefined, automations: [] });
    expect(loaderProblems(['a-demo'], [demo, kase])).toEqual([]);
    expect(loaderProblems(['a-demo', 'x-demo', 'c-case'], [demo, kase])).toEqual([
      '로더만 있고 manifest 가 없음: x-demo',
      '라이브 데모가 아닌 항목의 로더: c-case',
    ]);
    expect(loaderProblems([], [demo])).toEqual(['로더가 없는 라이브 데모: a-demo']);
  });
});

describe('커밋 이메일과 보고서', () => {
  it('공개 커밋 이메일은 example.com 또는 GitHub no-reply 형식만', () => {
    expect(isPublishableEmail('david' + '@example.com')).toBe(true);
    expect(isPublishableEmail('1234567+david' + '@' + 'users.noreply.github.com')).toBe(true);
    expect(isPublishableEmail('david' + '@' + 'mail.test')).toBe(false);
    expect(emailKind('david' + '@example.com')).toBe('example');
    expect(emailKind('david' + '@' + 'users.noreply.github.com')).toBe('github-noreply');
  });
  it('보고서는 수치·묶음만 쓰고 경로·이메일 값을 쓰지 않는다', () => {
    const md = renderExportReport({
      date: '2026-12-01',
      sourceSha: 'abc1234',
      included: 10,
      excluded: [`${SUPER}plans/x.md`, PROG, 'security/reports/a.md', 'x.local.md', 'random.txt'],
      emailKind: 'example',
      commitCount: 1,
      remoteCount: 0,
    });
    expect(md).toContain('- 포함 파일: 10개');
    expect(md).toContain('- 커밋 수: 1');
    expect(md).toContain('- remote: 0개');
    expect(md).toContain(`| ${SUPER} | 1 |`);
    expect(md).toContain('| 허용 목록 밖 | 1 |');
    expect(md).not.toContain('@');
    expect(md).not.toMatch(/[A-Za-z]:[\\/]/);
  });
});

describe('planExport (후보·최종, 게이트 미완 폴더 제외)', () => {
  const ready = m({ id: 'a-demo', route: '/demo/a-demo' });
  const approved = m({ id: 'b-demo', route: '/demo/b-demo', gate: approvedGate });
  const pending = m({ id: 'c-case', type: 'case-study', route: undefined, automations: [], gate: { ...approvedGate, permission: false } });
  const projects = [
    { manifest: ready, dir: 'projects/x/a-demo' },
    { manifest: approved, dir: 'projects/x/b-demo/' },
    { manifest: pending, dir: 'projects/case-studies/c-case' },
  ];
  it('후보는 publishApproved 를 보지 않고, 게이트 미완 프로젝트는 폴더째 뺀다', () => {
    const plan = planExport(projects, { candidate: true });
    expect(plan.included.map((x) => x.id)).toEqual(['a-demo', 'b-demo']);
    expect(plan.blockers).toEqual([]);
    expect(plan.pending).toEqual([{ id: 'c-case', reasons: ['게이트 미완: permission'] }]);
    expect(plan.excludedPrefixes).toEqual(['projects/case-studies/c-case/', 'screenshots/demo-c-case-', 'tests/e2e/c-case.spec.ts']);
    expect(plan.includedDirs).toEqual(['projects/x/a-demo/', 'projects/x/b-demo/']);
  });
  it('최종은 실리는 항목이 모두 publishApproved=true 여야 한다', () => {
    expect(planExport(projects, { candidate: false }).blockers).toEqual([{ id: 'a-demo', reasons: ['publishApproved=false'] }]);
    expect(planExport(projects.slice(1), { candidate: false }).blockers).toEqual([]);
  });
  it('게이트 미완 폴더의 파일은 허용 목록 안이어도 빠지고 보고서에서 묶음으로 센다', () => {
    const dirs = ['projects/case-studies/c-case/'];
    const { include, exclude } = selectExportFiles(['projects/case-studies/c-case/manifest.json', 'projects/x/a-demo/manifest.json', '.gitattributes'], dirs);
    expect(include).toEqual(['.gitattributes', 'projects/x/a-demo/manifest.json']);
    expect(exclude).toEqual(['projects/case-studies/c-case/manifest.json']);
    const md = renderExportReport({
      date: '2026-12-01', sourceSha: 'abc1234', included: 2, excluded: exclude, emailKind: 'github-noreply', commitCount: 1, remoteCount: 0,
      candidate: true, projects: ['a-demo'], pending: [{ id: 'c-case', reasons: ['게이트 미완: permission'] }], excludedPrefixes: dirs,
    });
    expect(md).toContain('후보(candidate)');
    expect(md).toContain('- 종류: 후보 export');
    expect(md).toContain('| 게이트 미완 프로젝트 | 1 |');
    expect(md).toContain('- 게이트 미완이라 뺀 프로젝트: c-case(게이트 미완: permission)');
    expect(md).not.toContain('@');
  });
});

describe('rewriteForExport (에이전트 지침이 export 에 없는 문서·비공개 파일을 가리키지 않게)', () => {
  it('지금 CLAUDE.md·AGENTS.md 를 고치면 참조가 없고 나머지 규칙은 남는다', () => {
    for (const f of ['CLAUDE.md', 'AGENTS.md']) {
      const src = readFileSync(f, 'utf8');
      const out = rewriteForExport(f, src);
      expect(out, f).not.toMatch(WORK_DOC_REF);
      expect(out, f).not.toContain('inventory-map');
      expect(out.length, f).toBeGreaterThan(src.length * 0.7);
    }
    const claude = rewriteForExport('CLAUDE.md', readFileSync('CLAUDE.md', 'utf8'));
    expect(claude).toContain('## 최우선 원칙');
    expect(claude).toContain('## 사용자 확인 필수');
    expect(claude).toContain('denylist.txt');
    expect(claude).not.toContain('## 세션 이어가기');
  });
  it('다른 파일은 그대로 두고, 고친 뒤에도 참조가 남으면 던진다', () => {
    expect(rewriteForExport('docs/x.md', `see ${PROG}`)).toBe(`see ${PROG}`);
    expect(() => rewriteForExport('AGENTS.md', `본문에 ${DECI} 언급`)).toThrow('AGENTS.md');
  });
});

describe('작업 문서 참조 검사(export 의 모든 텍스트 파일)', () => {
  it('작업 문서 경로·설계 결정 번호·스펙 절 표기를 잡는다', () => {
    for (const t of [PROG, DECI, `${SUPER}plans/x.md`, 'DECI' + 'SIONS 참조', '스펙 ' + '§4.1', '규칙(' + 'D11)', '규칙(' + 'D9·' + 'D11)', '계획 ' + 'Task 3']) {
      expect(WORK_DOC_REF.test(t), t).toBe(true);
    }
    for (const t of ['D3 차트', 'translate3d(0,0,0)', 'id: "d12"', '2D 화면', 'docs/specs/a.md', 'P2-06 공개해']) {
      expect(WORK_DOC_REF.test(t), t).toBe(false);
    }
  });
  it('텍스트 파일만 보고 lock 파일·이미지는 건너뛴다', () => {
    expect(
      workDocRefs([
        { path: 'a.ts', text: `// ${PROG}` },
        { path: 'b.md', text: '문제 없음' },
        { path: 'package-lock.json', text: '"integrity": "sha512-x(' + 'D11)y"' },
        { path: 'c.png', text: PROG },
      ]),
    ).toEqual(['a.ts']);
  });
  it('지금 export 에 실릴 텍스트 파일(에이전트 지침은 조정 뒤)에는 작업 문서 참조가 없다', () => {
    // git 없이도(독립 실행 검사의 압축 해제본) 돌도록 디스크를 걷는다. 설치물·생성물 폴더는 건너뛴다.
    const SKIP = new Set(['node_modules', 'generated', 'dist', 'dist-e2e', 'test-results', 'playwright-report']);
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? (SKIP.has(d.name) || d.name.startsWith('.') ? [] : walk(`${dir}/${d.name}`)) : [`${dir}/${d.name}`],
      );
    const files = [...EXPORT_DIRS.flatMap((d) => (existsSync(d) ? walk(d.slice(0, -1)) : [])), ...EXPORT_FILES.filter((f) => existsSync(f))];
    const { include } = selectExportFiles(files);
    const texts = include.map((path) => ({ path, text: rewriteForExport(path, readFileSync(path, 'utf8')) }));
    expect(workDocRefs(texts)).toEqual([]);
  });
});

describe('후보 export 표시와 push 막기', () => {
  it('후보 커밋 메시지는 push 금지를 밝히고, 최종은 그대로', () => {
    expect(exportCommitMessage(true)).toBe('candidate — DO NOT PUSH (not approved)');
    expect(exportCommitMessage(false)).toBe('chore: initial public release');
  });
  it('후보에는 실패하는 pre-push 훅을, 최종에는 훅을 두지 않는다', () => {
    const hook = prePushHook(true);
    expect(hook).not.toBeNull();
    expect(hook!.startsWith('#!/bin/sh\n')).toBe(true);
    expect(hook).toContain('exit 1');
    expect(hook).toMatch(/candidate/i);
    expect(prePushHook(false)).toBeNull();
  });
});

describe('트리 검사(ls-tree 모드)', () => {
  const Z = String.fromCharCode(0);
  const out = ['100644 blob aaaa\tREADME.md', '100755 blob bbbb\tscripts/run.sh', '120000 blob cccc\tdocs/link.md', '160000 commit dddd\tvendor/sub'].join(Z) + Z;
  it('모드와 경로를 읽는다(경로의 공백·한글 그대로)', () => {
    expect(parseLsTree(`100644 blob aaaa\t사례 문서.md${Z}`)).toEqual([{ mode: '100644', path: '사례 문서.md' }]);
    expect(parseLsTree(out).map((e) => e.mode)).toEqual(['100644', '100755', '120000', '160000']);
  });
  it('심볼릭 링크·서브모듈이 있으면 문제로 알린다', () => {
    expect(treeProblems(parseLsTree(out))).toEqual(['심볼릭 링크: docs/link.md', '서브모듈: vendor/sub']);
    expect(treeProblems(parseLsTree(out).slice(0, 2))).toEqual([]);
  });
});

describe('strayProjectFiles (실리는 프로젝트 폴더 밖의 projects/ 파일)', () => {
  const included = ['projects/x/a-demo/'];
  const excluded = ['projects/case-studies/c-case/'];
  it('분류 폴더의 .gitkeep 과 실리는·빠지는 프로젝트 폴더 안은 문제없다', () => {
    const paths = ['projects/x/.gitkeep', 'projects/x/a-demo/manifest.json', 'projects/case-studies/c-case/manifest.json', 'README.md'];
    expect(strayProjectFiles(paths, included, excluded)).toEqual([]);
  });
  it('manifest 없는 폴더나 분류 폴더에 바로 놓인 파일은 알린다', () => {
    expect(strayProjectFiles(['projects/x/orphan/src/a.ts', 'projects/x/notes.md', 'projects/readme.md'], included, excluded)).toEqual([
      'projects/x/orphan/src/a.ts',
      'projects/x/notes.md',
      'projects/readme.md',
    ]);
  });
});

describe('보고서: 빠진 데모의 사전 키', () => {
  it('게이트 미완 프로젝트가 있으면 공용 사전 키가 남는다는 안내를 쓴다', () => {
    const md = renderExportReport({
      date: '2026-12-01', sourceSha: 'abc1234', included: 1, excluded: [], emailKind: 'example', commitCount: 1, remoteCount: 0,
      candidate: true, projects: ['a-demo'], pending: [{ id: 'c-demo', reasons: ['게이트 미완: permission'] }], excludedPrefixes: [],
    });
    expect(md).toContain('공용 사전(shared/i18n)의 키는 남는다');
  });
});

describe('skillsGate (기술 레벨 사용자 확인)', () => {
  it('최종 export 는 미확인 항목이 있으면 실패한다', () => {
    expect(skillsGate(['a', 'b'], false)).toEqual({ fail: '기술 레벨을 사용자가 확인하지 않은 항목이 있어 최종 export 를 만들지 않습니다: a, b' });
  });
  it('후보 export 는 경고만 낸다', () => {
    expect(skillsGate(['a'], true)).toEqual({ warn: '  기술 레벨 미확인(후보라 계속): a' });
  });
  it('모두 확인되면 통과한다', () => {
    expect(skillsGate([], false)).toEqual({});
  });
  it('저장소의 기술 항목은 모두 확인돼 최종 export 조건을 통과한다(2026-12-06)', () => {
    expect(skillsGate(unconfirmedSkills(), false)).toEqual({});
  });
});
