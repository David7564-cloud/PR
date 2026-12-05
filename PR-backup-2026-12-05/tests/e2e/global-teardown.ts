import { execSync } from 'node:child_process';

/** E2E 가 끝나면 fixture 가 들어간 생성 레지스트리를 production 레지스트리로 되돌린다. */
export default function globalTeardown(): void {
  execSync('npm run registry', { stdio: 'inherit' });
}
