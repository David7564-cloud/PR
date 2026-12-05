import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Denylist } from './denylist';
import type { Rule, RuleCategory } from './rules';
import { scanText, type Finding } from './scan';
import { applyExemptions, type Exemption, type ExemptionLookup } from './exemptions';

/**
 * 이력(diff·태그 메시지)에는 금칙어와 시크릿·연락처 규칙만 적용한다.
 * 인프라·업무 식별자 규칙은 과거 커밋의 "쪼갠 테스트 픽스처"를 diff 형식에서 오탐하므로 제외한다.
 */
const HISTORY_CATEGORIES = new Set<RuleCategory>(['secret', 'contact']);

function git(cwd: string, args: string[]): string | null {
  try {
    return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 512 * 1024 * 1024,
      // 검사 대상 폴더 위로 저장소를 찾아 올라가지 않게 한다
      env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(resolve(cwd)) },
    });
  } catch {
    return null;
  }
}

export interface GitCheckResult {
  findings: Finding[];
  warnings: string[];
}

/**
 * Applies the location-scoped exemptions to each file section of a `git log -p` patch,
 * keyed by the post-image path of its `diff --git` header. Lines keep their count.
 */
export function redactPatchByFile(patch: string, exemptions: ExemptionLookup): string {
  let phrases: Exemption[] = [];
  return patch
    .split('\n')
    .map((line) => {
      if (line.startsWith('commit ')) phrases = [];
      const header = /^diff --git a\/.* b\/(.*)$/.exec(line);
      if (header) phrases = exemptions(header[1]);
      return phrases.length ? applyExemptions(line, phrases) : line;
    })
    .join('\n');
}

export function checkGit(cwd: string, denylist: Denylist, rules: Rule[], exemptions?: ExemptionLookup): GitCheckResult {
  const warnings: string[] = [];
  const findings: Finding[] = [];
  if (!existsSync(join(cwd, '.git'))) {
    warnings.push('git 저장소가 아닙니다(.git 없음). 이력 검사를 건너뜁니다.');
    return { findings, warnings };
  }
  let unreadable = false;
  const historyRules = rules.filter((r) => HISTORY_CATEGORIES.has(r.category));

  const log = git(cwd, ['log', '--all', '--format=%an%n%ae%n%cn%n%ce%n%B']);
  if (log === null) unreadable = true;
  else findings.push(...scanText(log, '<git-log>', denylist, rules));

  // 메시지는 위 메타데이터 검사(전체 규칙)에서 보므로 여기서는 커밋 id 와 diff 만 출력한다
  // --diff-merges=first-parent: 머지 커밋에서만 생긴 변경(충돌 해결 등)도 diff 로 출력한다
  const patch = git(cwd, ['log', '--all', '-p', '--no-color', '--no-ext-diff', '--diff-merges=first-parent', '--format=commit %H']);
  if (patch === null) unreadable = true;
  else if (!exemptions) findings.push(...scanText(patch, '<git-history>', denylist, historyRules));
  else {
    // Same split as the file scan: other rules on the original diff, the denylist on the redacted diff.
    findings.push(...scanText(patch, '<git-history>', { ...denylist, terms: [], exact: [] }, historyRules));
    findings.push(...scanText(redactPatchByFile(patch, exemptions), '<git-history>', { ...denylist, colors: [] }, []));
  }

  const tags = git(cwd, ['for-each-ref', 'refs/tags', '--format=%(contents)']);
  if (tags === null) unreadable = true;
  else findings.push(...scanText(tags, '<git-tags>', denylist, historyRules));

  if (unreadable) findings.push({ file: '<git>', line: 0, ruleId: 'git-unreadable', category: 'git', masked: '-' });

  const remotes = git(cwd, ['remote'])?.trim();
  if (remotes) warnings.push('git remote 가 설정되어 있습니다. 공개 승인 전에는 push 하지 마세요.');
  return { findings, warnings };
}
