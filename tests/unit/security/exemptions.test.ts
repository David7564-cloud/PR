import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDenylist } from '@security/scanner/denylist';
import { applyExemptions, exemptionLookup } from '@security/scanner/exemptions';
import { careerExemptionScopes } from '@security/scanner/career-exemptions';
import { checkGit, redactPatchByFile } from '@security/scanner/git';
import { createRules } from '@security/scanner/rules';
import { scanDirectory } from '@security/scanner/scan';

const denylist = parseDenylist('acme\nother secret\nexact:zx team\ncolor:#aa11bb', 'test');
const rules = createRules({ urlHosts: [] });
const PHONE = '010' + '-1234-' + '5678';
const ids = (findings: { file: string; ruleId: string }[]) => findings.map((f) => `${f.file}:${f.ruleId}`).sort();
const approved = { value: 'Acme · ZX team', redacted: '  ·  ' };
const lookup = exemptionLookup([
  { files: ['data/profile.json'], prefixes: ['dist/assets/'], phrases: [approved] },
  { files: ['def/names.ts'], phrases: [{ value: 'Acme', redacted: ' ' }] },
]);

function tree(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'scan-exempt-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

describe('applyExemptions', () => {
  it('replaces every occurrence, longest phrase first', () => {
    const text = 'Acme · ZX team / Acme';
    expect(applyExemptions(text, [{ value: 'Acme', redacted: '_' }, approved])).toBe('  ·   / _');
  });
});

describe('exemptionLookup', () => {
  it('matches exact files and prefixes only', () => {
    expect(lookup('data/profile.json')).toEqual([approved]);
    expect(lookup('dist/assets/index-abc.js')).toEqual([approved]);
    expect(lookup('data/profile.json.bak')).toEqual([]);
    expect(lookup('src/data/profile.json')).toEqual([]);
  });
  it('rejects unsafe prefixes and empty phrases', () => {
    expect(() => exemptionLookup([{ files: [], prefixes: ['dist'], phrases: [approved] }])).toThrow(/prefix/);
    expect(() => exemptionLookup([{ files: ['a'], phrases: [{ value: ' ', redacted: '' }] }])).toThrow(/empty/);
  });
});

describe('scanDirectory with exemptions', () => {
  it('passes the approved phrase only in its scoped files', () => {
    const root = tree({
      'data/profile.json': `{"title":"${approved.value}"}\n`,
      'src/page.ts': `const t = '${approved.value}';\n`,
    });
    expect(ids(scanDirectory({ root, denylist, rules, exemptions: lookup }))).toEqual([
      'src/page.ts:denylist-exact',
      'src/page.ts:denylist-term',
    ]);
  });
  it('still reports other denylist terms, bare names, colors and generic rules in a scoped file', () => {
    const root = tree({
      'data/profile.json': `{"a":"${approved.value}","b":"Acme alone","c":"other secret","d":"#AA11BB","e":"${PHONE}"}\n`,
    });
    expect(ids(scanDirectory({ root, denylist, rules, exemptions: lookup }))).toEqual([
      'data/profile.json:contact-phone-kr',
      'data/profile.json:denylist-color',
      'data/profile.json:denylist-term',
      'data/profile.json:denylist-term',
    ]);
  });
  it('applies prefixes to the reported path (with pathPrefix)', () => {
    const root = tree({ 'assets/index-abc.js': `var t="${approved.value}";\n` });
    expect(ids(scanDirectory({ root, denylist, rules, bundle: true, pathPrefix: 'dist/', exemptions: lookup }))).toEqual([]);
    expect(ids(scanDirectory({ root, denylist, rules, bundle: true, exemptions: lookup }))).toEqual([
      'assets/index-abc.js:denylist-exact',
      'assets/index-abc.js:denylist-term',
    ]);
  });
  it('bare-name scope does not hide a different term', () => {
    const root = tree({ 'def/names.ts': "export const names = ['Acme'];\nconst x = 'other secret';\n" });
    expect(ids(scanDirectory({ root, denylist, rules, exemptions: lookup }))).toEqual(['def/names.ts:denylist-term']);
  });
});

describe('git history with exemptions', () => {
  it('redacts only inside the diff sections of scoped files', () => {
    const patch = [
      'commit 1',
      'diff --git a/data/profile.json b/data/profile.json',
      `+{"t":"${approved.value}"}`,
      'diff --git a/src/page.ts b/src/page.ts',
      `+const t = '${approved.value}';`,
      'commit 2',
      `+orphan ${approved.value}`,
    ].join('\n');
    const out = redactPatchByFile(patch, lookup).split('\n');
    expect(out).toHaveLength(7);
    expect(out[2]).not.toContain('Acme');
    expect(out[4]).toContain(approved.value);
    expect(out[6]).toContain(approved.value);
  });
  it('checkGit reports the phrase in other files but not in scoped ones', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gitscan-exempt-'));
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args], { cwd: dir, stdio: 'ignore' });
    git('init', '-q');
    git('config', 'user.name', 'Test User');
    git('config', 'user.email', 'test' + '@' + 'example.com');
    mkdirSync(join(dir, 'data'));
    writeFileSync(join(dir, 'data', 'profile.json'), `{"t":"${approved.value}"}\n`);
    git('add', '-A');
    git('commit', '-q', '-m', 'scoped');
    expect(checkGit(dir, denylist, rules, lookup).findings).toEqual([]);
    expect(checkGit(dir, denylist, rules).findings.map((f) => f.ruleId).sort()).toEqual(['denylist-exact', 'denylist-term']);
    writeFileSync(join(dir, 'other.txt'), `${approved.value}\n`);
    git('add', '-A');
    git('commit', '-q', '-m', 'unscoped');
    expect(checkGit(dir, denylist, rules, lookup).findings.map((f) => `${f.file}:${f.ruleId}`).sort()).toEqual([
      '<git-history>:denylist-exact',
      '<git-history>:denylist-term',
    ]);
  });
});

describe('career exemption scopes', () => {
  it('limit the reviewed labels to profile data, build output and the exemption files', () => {
    const files = careerExemptionScopes.flatMap((s) => s.files).sort();
    expect(files).toEqual([
      'integration/apply-v5.mjs',
      'security/scanner/public-career.ts',
      'shared/content/profile.json',
      'tests/e2e/public-career-scope.spec.ts',
      'tests/unit/security/public-career.test.ts',
    ]);
    expect(careerExemptionScopes.flatMap((s) => s.prefixes ?? [])).toEqual(['dist/assets/']);
    expect(careerExemptionScopes.every((s) => s.phrases.length > 0)).toBe(true);
  });
});
