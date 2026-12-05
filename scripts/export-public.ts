import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findManifests, stripBom } from '@shared/registry/build';
import { parseManifest } from '@shared/registry/schema';
import { parseSkills } from '@shared/content/skills-schema';
import { unconfirmedSkills } from '@shared/content/skills';
import {
  demoLoaderIds,
  emailKind,
  exportCommitMessage,
  EXPORT_MARKER,
  isPublishableEmail,
  loaderProblems,
  parseLsTree,
  planExport,
  prePushHook,
  renderExportReport,
  rewriteForExport,
  selectExportFiles,
  skillsGate,
  strayProjectFiles,
  treeProblems,
  workDocRefs,
  type ExportProject,
} from './lib/publish';

// 공개 export: HEAD 의 허용 경로만 저장소 밖 새 폴더로 옮겨 git init + 단일 커밋을 만든다.
// remote 를 추가하지 않고 push 하지 않는다. push 는 사용자의 명시 승인 뒤 사람이(또는 승인받은 세션이) 따로 한다.
//
//   후보:  npm run export:candidate            (= --candidate --out ../david-ai-portfolio-publish --replace)
//   최종:  npm run export:public -- --out <폴더> [--replace]   (실리는 항목이 모두 publishApproved=true 일 때만)
//   검사만: npm run export:public -- --dry-run [--candidate]
//
// 커밋 작성자 이메일은 --email 또는 환경 변수 EXPORT_AUTHOR_EMAIL(기본 example.com 주소). 저장소 파일·export 의
// git 설정에 쓰지 않고 커밋 명령에만 넘긴다.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const dryRun = args.includes('--dry-run');
const replace = args.includes('--replace');
const candidate = args.includes('--candidate');
const outArg = opt('--out');
const email = opt('--email') ?? process.env.EXPORT_AUTHOR_EMAIL ?? 'david@example.com';
const COAUTHOR = 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>';
const kind = candidate ? '후보(candidate)' : '최종';

function fail(message: string): never {
  console.error(`[export] 중단: ${message}`);
  process.exit(1);
}
const git = (cwd: string, a: string[]) =>
  execFileSync('git', ['-c', 'core.quotepath=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const posix = (p: string) => p.split(sep).join('/');

if (!isPublishableEmail(email)) fail('작성자 이메일은 example.com 주소 또는 GitHub no-reply 주소만 쓸 수 있습니다.');
console.log(`[export] 종류: ${kind}`);

// 1. projects/ 의 manifest 전부와 그 폴더
const projects: ExportProject[] = [];
const errors: string[] = [];
for (const file of findManifests(join(root, 'projects'), (abs, m) => errors.push(`${posix(relative(root, abs))}: ${m}`))) {
  const rel = posix(relative(root, file));
  try {
    const r = parseManifest(JSON.parse(stripBom(readFileSync(file, 'utf8'))));
    if (r.ok) projects.push({ manifest: r.manifest, dir: `${posix(relative(root, dirname(file)))}/` });
    else errors.push(...r.errors.map((e) => `${rel}: ${e}`));
  } catch (e) {
    errors.push(`${rel}: ${(e as Error).message}`);
  }
}
if (errors.length > 0) fail(`manifest 오류\n  ${errors.join('\n  ')}`);

// 2. 공개 가드: 게이트 미완 프로젝트는 폴더째 뺀다. 최종 export 는 실리는 항목이 모두 publishApproved=true 여야 한다.
const plan = planExport(projects, { candidate });
for (const b of plan.pending) console.log(`  게이트 미완이라 뺌: ${b.id} (${b.reasons.join(' · ')})`);
if (plan.blockers.length > 0) {
  fail(
    `공개 승인되지 않은 항목이 있어 최종 export 를 만들지 않습니다(후보는 --candidate).\n${plan.blockers.map((b) => `  - ${b.id}: ${b.reasons.join(' · ')}`).join('\n')}`,
  );
}
if (plan.included.length === 0) fail('실을 프로젝트가 없습니다.');

// 2-1. 기술 레벨은 사용자가 항목마다 확인해야 공개한다.
const sk = parseSkills(JSON.parse(stripBom(readFileSync(join(root, 'shared', 'content', 'skills.json'), 'utf8'))));
if (!sk.ok) fail(`skills.json 오류\n  ${sk.errors.join('\n  ')}`);
const sg = skillsGate(unconfirmedSkills(sk.file.skills), candidate);
if (sg.fail) fail(sg.fail);
if (sg.warn) console.log(sg.warn);

// 3. 데모 지연 로더 = 실리는 라이브 데모(도달 경로 없는 청크·없는 폴더 import 방지)
const loaderIssues = loaderProblems(demoLoaderIds(readFileSync(join(root, 'apps', 'portfolio', 'src', 'demos.ts'), 'utf8')), plan.included);
if (loaderIssues.length > 0) fail(`데모 로더 불일치\n  ${loaderIssues.join('\n  ')}`);

// 4. 실을 파일(HEAD 기준). 심볼릭 링크·서브모듈이 있으면 중단한다(링크를 따라가 저장소 밖 파일이 실리는 일 방지).
const tree = parseLsTree(git(root, ['ls-tree', '-r', '-z', 'HEAD']));
const treeIssues = treeProblems(tree);
if (treeIssues.length > 0) fail(`export 할 수 없는 항목\n  ${treeIssues.join('\n  ')}`);
const tracked = tree.map((e) => e.path);
// projects/ 의 파일은 실리는 프로젝트 폴더나 빼는 경로(게이트 미완) 중 하나에 속해야 한다(manifest 없는 폴더 방지).
const strays = strayProjectFiles(tracked, plan.includedDirs, plan.excludedPrefixes);
if (strays.length > 0) fail(`프로젝트 폴더 밖이거나 manifest 가 없는 projects/ 파일\n  ${strays.join('\n  ')}`);
const { include, exclude } = selectExportFiles(tracked, plan.excludedPrefixes);
console.log(`[export] 프로젝트 ${plan.included.length}개: ${plan.included.map((m) => m.id).join(', ')}`);
console.log(`[export] 포함 ${include.length}개 · 제외 ${exclude.length}개`);
for (const p of exclude) console.log(`  제외: ${p}`);
if (dryRun) {
  console.log('[export] dry-run: 검사만 했고 파일을 만들지 않았습니다.');
  process.exit(0);
}

// 5. 작업 트리·출력 폴더 확인
if (git(root, ['status', '--porcelain', '--untracked-files=no']).trim() !== '') {
  fail('추적 파일에 커밋하지 않은 변경이 있습니다. export 는 HEAD 기준이므로 먼저 커밋하세요.');
}
if (!outArg) fail('--out <폴더> 가 필요합니다(저장소 밖, 예: ../david-ai-portfolio-publish).');
const out = resolve(root, outArg);
const rel = relative(root, out);
if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) fail('출력 폴더는 저장소 밖이어야 합니다.');
if (existsSync(out)) {
  if (!replace) fail('출력 폴더가 이미 있습니다. 이 스크립트가 만든 폴더면 --replace 로 다시 만듭니다.');
  if (!existsSync(join(out, '.git', EXPORT_MARKER))) fail('출력 폴더가 이 스크립트가 만든 export 가 아니라서 지우지 않습니다.');
}

// 6. HEAD 를 임시 폴더에 풀어 실을 내용을 만들고(에이전트 지침은 export 에 맞게 조정) 검사한 뒤에만 출력 폴더를 바꾼다.
const tmp = mkdtempSync(join(tmpdir(), 'david-portfolio-export-'));
const contents = new Map<string, Buffer>();
try {
  execFileSync('git', ['archive', '--format=tar', '-o', join(tmp, 'head.tar'), 'HEAD'], { cwd: root, stdio: 'inherit' });
  // tar 인자에 드라이브 문자 경로를 넣지 않는다(GNU tar 는 `C:` 를 원격 호스트로 해석한다).
  execFileSync('tar', ['-xf', 'head.tar'], { cwd: tmp, stdio: 'inherit' });
  for (const p of include) {
    const src = join(tmp, p);
    // 링크를 따라가지 않는다: 일반 파일만 읽는다(트리 검사를 지나도 풀린 결과를 한 번 더 확인).
    if (!lstatSync(src).isFile()) fail(`일반 파일이 아닙니다: ${p}`);
    const buf = readFileSync(src);
    contents.set(p, p === 'CLAUDE.md' || p === 'AGENTS.md' ? Buffer.from(rewriteForExport(p, buf.toString('utf8')), 'utf8') : buf);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
const refs = workDocRefs([...contents].map(([path, buf]) => ({ path, text: buf.toString('utf8') })));
if (refs.length > 0) fail(`export 에 없는 작업 문서를 가리키는 파일\n  ${refs.join('\n  ')}`);
if (existsSync(out)) rmSync(out, { recursive: true, force: true });
for (const [p, buf] of contents) {
  const dest = join(out, p);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, buf);
}

// 7. 새 저장소 + 단일 커밋(remote 없음). 작성자는 커밋 명령에만 넘기고 git 설정에 저장하지 않는다.
const g = (a: string[]) => execFileSync('git', a, { cwd: out, stdio: 'inherit' });
g(['init', '-q', '-b', 'main']);
g(['config', 'core.autocrlf', 'false']);
g(['add', '-A']);
g(['-c', 'user.name=David', '-c', `user.email=${email}`, 'commit', '-q', '-m', exportCommitMessage(candidate), '-m', COAUTHOR]);
writeFileSync(join(out, '.git', EXPORT_MARKER), `created by scripts/export-public.ts (${candidate ? 'candidate' : 'final'})\n`);
// 후보 export 는 push 를 훅으로 막는다(사용자 공개 승인 뒤 최종 export 를 다시 만든다).
const hook = prePushHook(candidate);
if (hook) writeFileSync(join(out, '.git', 'hooks', 'pre-push'), hook, { mode: 0o755 });
const commitCount = Number(git(out, ['rev-list', '--count', 'HEAD']).trim());
const remotes = git(out, ['remote']).trim();
if (commitCount !== 1) fail(`export 커밋 수가 1이 아닙니다: ${commitCount}`);
if (remotes !== '') fail('export 저장소에 remote 가 있습니다.');

// 8. 로컬 전용 보고서(커밋 안 됨: *.local.*)
const report = renderExportReport({
  date: new Date().toLocaleDateString('sv-SE'),
  sourceSha: git(root, ['rev-parse', '--short', 'HEAD']).trim(),
  included: include.length,
  excluded: exclude,
  emailKind: emailKind(email),
  commitCount,
  remoteCount: 0,
  candidate,
  projects: plan.included.map((m) => m.id),
  pending: plan.pending,
  excludedPrefixes: plan.excludedPrefixes,
});
writeFileSync(join(root, 'docs', 'publish-report.local.md'), report);
console.log(`[export] OK — ${kind} 단일 커밋 export 를 만들었습니다(${git(out, ['rev-parse', '--short', 'HEAD']).trim()}). remote 는 추가하지 않았습니다. 보고서: docs/publish-report.local.md`);
console.log('[export] 다음: export 폴더에서 검증 명령을 실행하세요. push 는 사용자 승인 뒤에만 합니다.');
