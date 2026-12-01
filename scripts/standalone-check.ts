import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 커밋된 내용(HEAD)만 임시 폴더로 풀어, 깨끗한 clone 에서도 설치·빌드·테스트가 되는지 확인한다.
// 작업 트리의 미커밋 파일·생성물·node_modules 는 들어가지 않는다.
const src = join(dirname(fileURLToPath(import.meta.url)), '..');
const dest = mkdtempSync(join(tmpdir(), 'david-portfolio-standalone-'));
const withE2e = process.argv.includes('--e2e');

const run = (cmd: string) => {
  console.log(`[standalone] ${cmd}`);
  execSync(cmd, { cwd: dest, stdio: 'inherit' });
};

let ok = false;
try {
  // tar 인자에 드라이브 문자 경로를 넣지 않는다(GNU tar 는 `C:` 를 원격 호스트로 해석한다).
  const archive = 'head.tar';
  console.log('[standalone] git archive HEAD');
  execFileSync('git', ['archive', '--format=tar', '-o', join(dest, archive), 'HEAD'], { cwd: src, stdio: 'inherit' });
  execFileSync('tar', ['-xf', archive], { cwd: dest, stdio: 'inherit' });
  rmSync(join(dest, archive));
  run('npm ci');
  run('npm run build');
  run('npm test');
  if (withE2e) {
    run('npx playwright install chromium');
    run('npm run test:e2e');
  }
  ok = true;
  console.log(`[standalone] OK — 커밋된 내용만으로 설치·빌드·단위 테스트${withE2e ? '·E2E' : ''}가 통과합니다.`);
} finally {
  if (!process.argv.includes('--keep')) rmSync(dest, { recursive: true, force: true });
  if (!ok) process.exitCode = 1;
}
