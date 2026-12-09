import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRegistry, stripBom } from '@shared/registry/build';
import { parseProfile, profileRefErrors } from '@shared/content/schema';
import { parseSkills, skillsRefErrors, skillsWarnings } from '@shared/content/skills-schema';
import { impactRefErrors, impactWarnings, parseImpact } from '@shared/content/impact-schema';
import { caseMetricErrors } from '@shared/registry/case-study';
import { launchCalendarCase } from '@shared/content/launch-calendar-case';

const cwd = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const mode = args.includes('--mode') ? args[args.indexOf('--mode') + 1] : 'production';
if (mode !== 'production' && mode !== 'development') {
  console.error(`[registry] --mode 는 production|development: ${mode}`);
  process.exit(1);
}
// --e2e: fixture 는 production 게이트 그대로, projects/ 의 실제 프로젝트는 게이트 미완이어도 포함(ready=false).
// tested 게이트가 E2E 통과를 요구하므로 실제 데모가 게이트 통과 전에도 E2E 대상이어야 한다.
const e2e = args.includes('--e2e');
const projectsRoot = join(cwd, 'projects');
const roots = [projectsRoot];
if (args.includes('--fixtures') || e2e) roots.push(join(cwd, 'tests', 'fixtures', 'projects'));

const built = buildRegistry({ roots, mode, cwd, includePendingRoots: e2e ? [projectsRoot] : [] });
const file = built.file;
const errors = [...built.errors];
const launchCalendar = file.entries.find((entry) => entry.id === 'launch-calendar');
if (launchCalendar) launchCalendar.caseStudy = launchCalendarCase;
const profileRel = 'shared/content/profile.json';
const pr = parseProfile(JSON.parse(stripBom(readFileSync(join(cwd, profileRel), 'utf8'))));
if (!pr.ok) errors.push(...pr.errors.map((e) => `${profileRel}: ${e}`));
else errors.push(...profileRefErrors(pr.profile, file.entries.map((e) => e.id)).map((e) => `${profileRel}: ${e}`));
const projectIds = file.entries.map((e) => e.id);
const impactRel = 'shared/content/impact.json';
const ir = parseImpact(JSON.parse(stripBom(readFileSync(join(cwd, impactRel), 'utf8'))));
if (!ir.ok) errors.push(...ir.errors.map((e) => `${impactRel}: ${e}`));
else {
  errors.push(...impactRefErrors(ir.impact, projectIds).map((e) => `${impactRel}: ${e}`));
  for (const w of impactWarnings(ir.impact)) console.warn(`[registry] 경고 ${impactRel}: ${w}`);
  errors.push(...caseMetricErrors(file.entries, ir.impact.metrics.map((m) => m.id)));
}
const skillsRel = 'shared/content/skills.json';
const sr = parseSkills(JSON.parse(stripBom(readFileSync(join(cwd, skillsRel), 'utf8'))));
if (!sr.ok) errors.push(...sr.errors.map((e) => `${skillsRel}: ${e}`));
else {
  errors.push(...skillsRefErrors(sr.file, projectIds).map((e) => `${skillsRel}: ${e}`));
  for (const w of skillsWarnings(sr.file)) console.warn(`[registry] 경고 ${skillsRel}: ${w}`);
}
if (errors.length > 0) {
  console.error('[registry] manifest 오류:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
const out = join(cwd, 'apps', 'portfolio', 'src', 'generated', 'registry.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(file, null, 2)}\n`);
console.log(`[registry] ${mode}${e2e ? ' (e2e: 준비 중인 projects/ 항목 포함)' : ''}: ${file.entries.length}개 항목 → apps/portfolio/src/generated/registry.json`);
