import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultDenylistPath, loadDenylist } from '@security/scanner/denylist';
import { checkGit } from '@security/scanner/git';
import { renderReport, reportFileName } from '@security/scanner/report';
import { readList, readUrlAllowlist } from '@security/scanner/allowlist';
import { createRules } from '@security/scanner/rules';
import { exemptionLookup } from '@security/scanner/exemptions';
import { careerExemptionScopes } from '@security/scanner/career-exemptions';
import { checkCsp, scanDirectory, type Finding } from '@security/scanner/scan';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const target = args.includes('--target') ? args[args.indexOf('--target') + 1] : 'all';
const skipGit = args.includes('--no-git');
const record = args.includes('--record');
if (!['src', 'dist', 'all'].includes(target)) {
  console.error(`[security] --target 은 src|dist|all 중 하나: ${target}`);
  process.exit(1);
}

let denylist: ReturnType<typeof loadDenylist>;
try {
  denylist = loadDenylist();
} catch (e) {
  console.error(`[security] ${(e as Error).message}`);
  process.exit(1);
}
if (!denylist) {
  console.error('[security] 금칙어 목록이 없습니다. 목록 없이 통과시키지 않습니다.');
  console.error(`[security] 위치: ${defaultDenylistPath()} (환경변수 DAVID_PORTFOLIO_DENYLIST 로 변경 가능)`);
  process.exit(1);
}

const rules = createRules({
  ...readUrlAllowlist(join(root, 'security', 'url-allowlist.txt')),
  ticketPrefixes: readList(join(root, 'security', 'ticket-prefix-allowlist.txt')),
});
const ignore = readList(join(root, 'security', 'scan-ignore.txt'));
const exemptions = exemptionLookup(careerExemptionScopes);

const findings: Finding[] = [];
const warnings: string[] = [];
const targets: string[] = [];

if (target === 'src' || target === 'all') {
  targets.push('src');
  findings.push(...scanDirectory({ root, denylist, rules, ignore, exemptions }));
  if (!skipGit) {
    const g = checkGit(root, denylist, rules, exemptions);
    findings.push(...g.findings);
    warnings.push(...g.warnings);
  }
}
if (target === 'dist' || target === 'all') {
  const dist = join(root, 'dist');
  if (!existsSync(dist)) {
    console.error('[security] dist/ 가 없습니다. 먼저 npm run build 를 실행하세요.');
    process.exit(1);
  }
  targets.push('dist');
  findings.push(...scanDirectory({ root: dist, denylist, rules, bundle: true, pathPrefix: 'dist/', exemptions }));
  const indexHtml = join(dist, 'index.html');
  findings.push(...checkCsp(existsSync(indexHtml) ? readFileSync(indexHtml, 'utf8') : ''));
}

for (const f of findings) console.log(`  ${f.file}:${f.line} [${f.ruleId}] ${f.masked}`);
for (const w of warnings) console.warn(`  경고: ${w}`);

const date = new Date().toLocaleDateString('sv-SE');
const reportDir = join(root, 'security', 'reports');
mkdirSync(reportDir, { recursive: true });
const reportFile = reportFileName(date, record);
writeFileSync(join(reportDir, reportFile), renderReport({ date, targets, findings, warnings }));

console.log(`[security] ${findings.length === 0 ? 'PASS' : `FAIL ${findings.length}건`} · 보고서 security/reports/${reportFile}`);
process.exit(findings.length === 0 ? 0 : 1);
