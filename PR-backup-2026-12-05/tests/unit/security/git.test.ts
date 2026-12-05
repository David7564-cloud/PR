import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDenylist } from '@security/scanner/denylist';
import { checkGit } from '@security/scanner/git';
import { createRules } from '@security/scanner/rules';

const denylist = parseDenylist('acme corp', 'test');
const rules = createRules({ urlHosts: [] });
const PHONE = '010' + '-1234-' + '5678';
const TICKET = 'PROJ' + '-12345';

function makeRepo(): { dir: string; git: (...args: string[]) => void } {
  const dir = mkdtempSync(join(tmpdir(), 'gitscan-'));
  // 전역 git 설정(서명·훅)과 무관하게 동작하도록 임시 저장소에서만 끈다
  const git = (...args: string[]) => {
    execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.hooksPath=', ...args], {
      cwd: dir,
      stdio: 'ignore',
    });
  };
  git('init', '-q');
  git('config', 'user.name', 'Test User');
  git('config', 'user.email', 'test' + '@' + 'example.com');
  return { dir, git };
}

const ids = (r: ReturnType<typeof checkGit>) => r.findings.map((f) => `${f.file}:${f.ruleId}`).sort();

describe('checkGit', () => {
  it('지운 파일에 남은 금칙어를 이력(diff)에서 찾는다', () => {
    const { dir, git } = makeRepo();
    writeFileSync(join(dir, 'a.txt'), 'hello acme corp\n');
    git('add', 'a.txt');
    git('commit', '-q', '-m', 'add file');
    rmSync(join(dir, 'a.txt'));
    git('add', '-A');
    git('commit', '-q', '-m', 'remove file');
    expect(ids(checkGit(dir, denylist, rules))).toEqual(['<git-history>:denylist-term', '<git-history>:denylist-term']);
  });

  it('머지 커밋에서만 생긴 변경도 이력에서 찾는다', () => {
    const { dir, git } = makeRepo();
    writeFileSync(join(dir, 'a.txt'), 'base\n');
    git('add', 'a.txt');
    git('commit', '-q', '-m', 'base');
    git('checkout', '-q', '-b', 'side');
    writeFileSync(join(dir, 'b.txt'), 'side\n');
    git('add', 'b.txt');
    git('commit', '-q', '-m', 'side');
    git('checkout', '-q', '-');
    writeFileSync(join(dir, 'c.txt'), 'main\n');
    git('add', 'c.txt');
    git('commit', '-q', '-m', 'main');
    git('merge', '-q', '--no-ff', '--no-commit', 'side');
    writeFileSync(join(dir, 'd.txt'), 'acme corp\n');
    git('add', 'd.txt');
    git('commit', '-q', '-m', 'merge');
    rmSync(join(dir, 'd.txt'));
    expect(ids(checkGit(dir, denylist, rules))).toContain('<git-history>:denylist-term');
  });

  it('exact 항목도 이력에서 찾는다', () => {
    const { dir, git } = makeRepo();
    writeFileSync(join(dir, 'a.txt'), 'met ONE Foo\n');
    git('add', 'a.txt');
    git('commit', '-q', '-m', 'add');
    const ex = parseDenylist('exact:one foo', 'test');
    expect(ids(checkGit(dir, ex, rules))).toEqual(['<git-history>:denylist-exact']);
  });

  it('커밋 메시지(메타데이터)를 검사한다', () => {
    const { dir, git } = makeRepo();
    writeFileSync(join(dir, 'a.txt'), 'ok\n');
    git('add', 'a.txt');
    git('commit', '-q', '-m', 'Acme Corp release');
    expect(ids(checkGit(dir, denylist, rules))).toEqual(['<git-log>:denylist-term']);
  });

  it('이력 diff 에는 시크릿·연락처 규칙만 적용한다', () => {
    const { dir, git } = makeRepo();
    writeFileSync(join(dir, 'a.txt'), `${PHONE}\n${TICKET}\n`);
    git('add', 'a.txt');
    git('commit', '-q', '-m', 'add');
    expect(ids(checkGit(dir, denylist, rules))).toEqual(['<git-history>:contact-phone-kr']);
  });

  it('주석 태그 메시지를 검사한다', () => {
    const { dir, git } = makeRepo();
    writeFileSync(join(dir, 'a.txt'), 'ok\n');
    git('add', 'a.txt');
    git('commit', '-q', '-m', 'init');
    git('tag', '-a', 'v1', '-m', 'for acme corp');
    expect(ids(checkGit(dir, denylist, rules))).toEqual(['<git-tags>:denylist-term']);
  });

  it('remote 가 있으면 경고한다', () => {
    const { dir, git } = makeRepo();
    git('remote', 'add', 'origin', 'https://' + 'example.com/x.git');
    expect(checkGit(dir, denylist, rules).warnings.join('\n')).toContain('remote');
  });

  it('.git 이 있는데 읽지 못하면 git-unreadable 발견으로 실패시킨다', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gitbroken-'));
    mkdirSync(join(dir, '.git'));
    expect(ids(checkGit(dir, denylist, rules))).toContain('<git>:git-unreadable');
  });

  it('.git 이 없으면 경고만 한다', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nogit-'));
    const r = checkGit(dir, denylist, rules);
    expect(r.findings).toEqual([]);
    expect(r.warnings.length).toBe(1);
  });
});
