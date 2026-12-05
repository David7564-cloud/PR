import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDenylist } from '@security/scanner/denylist';
import { createRules } from '@security/scanner/rules';
import { checkCsp, maskValue, parseCsp, scanDirectory, scanText } from '@security/scanner/scan';

const denylist = parseDenylist('acme corp\n에이크미\ncolor:#aa11bb', 'test');
const rules = createRules({ urlHosts: [] });
const PHONE = '010' + '-1234-' + '5678';
const ids = (findings: { file: string; ruleId: string }[]) => findings.map((f) => `${f.file}:${f.ruleId}`).sort();

describe('maskValue', () => {
  it('첫 글자만 남긴다', () => {
    expect(maskValue('secret')).toBe('s***');
    expect(maskValue('a')).toBe('*');
  });
});

describe('scanText', () => {
  it('줄 번호와 규칙 id 를 보고하고 값은 마스킹한다', () => {
    const f = scanText('ok line\nhello ACME corp\nbg: #AA11BB', 'a.txt', denylist, rules);
    expect(f.map((x) => [x.line, x.ruleId])).toEqual([
      [2, 'denylist-term'],
      [3, 'denylist-color'],
    ]);
    expect(f[0].masked).toBe('a***');
  });
  it('줄을 넘어 쪼개진 금칙어를 line 0 으로 보고한다', () => {
    const f = scanText('Acme\nCorp', 'a.txt', denylist, rules);
    expect(f.map((x) => [x.line, x.ruleId])).toEqual([[0, 'denylist-term']]);
  });
  it('JSX·엔티티·제로폭·슬래시로 쪼갠 금칙어도 찾는다', () => {
    for (const s of ["<p>Acme{' '}Corp</p>", 'Acme' + '&nb' + 'sp;' + 'Corp', 'Acme​Corp', 'Acme/Corp', '에이크미 소개']) {
      expect(scanText(s, 'a.txt', denylist, rules).map((x) => x.ruleId)).toEqual(['denylist-term']);
    }
  });
});

describe('exact 항목 검사', () => {
  const ex = parseDenylist('exact:one foo', 'test');
  it('줄 단위는 줄 번호로, 줄을 넘는 경우는 line 0 으로 denylist-exact 를 보고한다', () => {
    const f = scanText('ok\nwe met ONE Foo\ndone foo', 'a.txt', ex, rules);
    expect(f.map((x) => [x.line, x.ruleId, x.masked])).toEqual([[2, 'denylist-exact', 'o***']]);
    expect(scanText('see ONE\nFoo here', 'a.txt', ex, rules).map((x) => [x.line, x.ruleId])).toEqual([[0, 'denylist-exact']]);
  });
  it('파일·폴더 이름에도 적용한다', () => {
    const root = mkdtempSync(join(tmpdir(), 'scan-exact-'));
    writeFileSync(join(root, 'one-foo-plan.txt'), 'x\n');
    mkdirSync(join(root, 'one'));
    writeFileSync(join(root, 'one', 'foo.txt'), 'x\n');
    writeFileSync(join(root, 'phone-foo.txt'), 'x\n');
    expect(ids(scanDirectory({ root, denylist: ex, rules }))).toEqual([
      'one-foo-plan.txt:filename-denylist-exact',
      'one/foo.txt:filename-denylist-exact',
    ]);
  });
});

describe('scanDirectory', () => {
  const setup = () => mkdtempSync(join(tmpdir(), 'scan-'));

  it('텍스트·바이너리·소스맵·제외 경로를 처리한다', () => {
    const root = setup();
    mkdirSync(join(root, 'src'));
    mkdirSync(join(root, 'node_modules'));
    writeFileSync(join(root, 'src', 'a.ts'), "const k = 'acme corp';\n");
    writeFileSync(join(root, 'node_modules', 'c.js'), 'acme corp\n');
    writeFileSync(join(root, 'src', 'x.js.map'), '{}');
    writeFileSync(join(root, 'src', 'font.ttf'), Buffer.from([0, 1, 2, 0, 3]));
    expect(ids(scanDirectory({ root, denylist, rules }))).toEqual(['src/a.ts:denylist-term', 'src/x.js.map:build-sourcemap']);
  });
  it('브라우저 자동화 도구의 로컬 산출물 폴더(.playwright-mcp)는 들여다보지 않는다', () => {
    const root = setup();
    mkdirSync(join(root, '.playwright-mcp'));
    writeFileSync(join(root, '.playwright-mcp', 'console.log'), 'acme corp https://example.org/x\n');
    expect(ids(scanDirectory({ root, denylist, rules }))).toEqual([]);
  });

  it('scan-ignore 는 정규식 규칙만 건너뛰고 금칙어는 계속 검사한다', () => {
    const root = setup();
    mkdirSync(join(root, 'skip'));
    writeFileSync(join(root, 'skip', 'b.ts'), `acme corp ${PHONE}\n`);
    writeFileSync(join(root, 'rules.ts'), `${PHONE}\n`);
    writeFileSync(join(root, 'rules.tsx'), `${PHONE}\n`);
    expect(ids(scanDirectory({ root, denylist, rules, ignore: ['skip/', 'rules.ts'] }))).toEqual([
      'rules.tsx:contact-phone-kr',
      'skip/b.ts:denylist-term',
    ]);
  });

  it('파일·폴더 이름도 검사한다', () => {
    const root = setup();
    writeFileSync(join(root, 'acme-corp-plan.txt'), 'nothing\n');
    mkdirSync(join(root, 'acme'));
    writeFileSync(join(root, 'acme', 'corp-notes.txt'), 'nothing\n');
    writeFileSync(join(root, `${PHONE}.txt`), 'nothing\n');
    expect(ids(scanDirectory({ root, denylist, rules }))).toEqual([
      `${PHONE}.txt:filename-contact-phone-kr`,
      'acme-corp-plan.txt:filename-denylist-term',
      'acme/corp-notes.txt:filename-denylist-term',
    ]);
  });

  it('UTF-16(BOM)·CP949 텍스트를 디코딩해 검사한다', () => {
    const root = setup();
    writeFileSync(join(root, 'le.txt'), Buffer.from('﻿acme corp\n', 'utf16le'));
    const be = Buffer.from('﻿acme corp\n', 'utf16le').swap16();
    writeFileSync(join(root, 'be.txt'), be);
    writeFileSync(join(root, 'cp949.txt'), Buffer.from([0xbf, 0xa1, 0xc0, 0xcc, 0xc5, 0xa9, 0xb9, 0xcc, 0x0a]));
    expect(ids(scanDirectory({ root, denylist, rules }))).toEqual([
      'be.txt:denylist-term',
      'cp949.txt:denylist-term',
      'le.txt:denylist-term',
    ]);
  });

  it('검사 못 하는 바이너리는 binary-unreviewed, 이미지는 시그니처로 메타데이터 검사', () => {
    const root = setup();
    writeFileSync(join(root, 'doc.pdf'), Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from([0]), Buffer.from('/Author (x)')]));
    writeFileSync(join(root, 'img.webp'), Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBPEXIF x')]));
    writeFileSync(join(root, 'c.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xfe, 0x00, 0x04, 0x41, 0x42, 0xff, 0xda, 0x00]));
    writeFileSync(join(root, 'clean.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xda, 0x00]));
    const len = Buffer.alloc(4);
    len.writeUInt32BE(3);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), len, Buffer.from('tEXtabc'), Buffer.alloc(4)]);
    writeFileSync(join(root, 'disguised.bin'), png);
    expect(ids(scanDirectory({ root, denylist, rules }))).toEqual([
      'c.jpg:image-metadata',
      'disguised.bin:image-metadata',
      'doc.pdf:binary-unreviewed',
      'img.webp:binary-unreviewed',
    ]);
  });

  it('이미지 확장자인데 시그니처가 맞지 않으면 binary-unreviewed', () => {
    const root = setup();
    writeFileSync(join(root, 'fake.png'), Buffer.from([0, 1, 2, 3]));
    writeFileSync(join(root, 'fake.jpg'), 'hello\n');
    writeFileSync(join(root, 'font.woff2'), Buffer.from([0, 1, 2, 3]));
    expect(ids(scanDirectory({ root, denylist, rules }))).toEqual(['fake.jpg:binary-unreviewed', 'fake.png:binary-unreviewed']);
  });

  it('bundle 모드에서만 JS 속성 접근 문맥을 내부 호스트에서 제외한다', () => {
    const root = setup();
    writeFileSync(join(root, 'a.js'), 'var x=r' + '.internal&&1;\n');
    expect(ids(scanDirectory({ root, denylist, rules }))).toEqual(['a.js:infra-internal-host']);
    expect(ids(scanDirectory({ root, denylist, rules, bundle: true }))).toEqual([]);
  });

  it('bundle 모드는 minifier 식별자 오탐을 넘기되 금칙어·연락처는 계속 잡는다', () => {
    const root = setup();
    writeFileSync(join(root, 'b.js'), 'delete C' + 'n.animationend.animation;\n');
    writeFileSync(join(root, 'c.js'), 'var t="acme ' + 'corp";var p="' + PHONE + '";\n');
    expect(ids(scanDirectory({ root, denylist, rules }))).toEqual(['b.js:business-package-id', 'c.js:contact-phone-kr', 'c.js:denylist-term']);
    expect(ids(scanDirectory({ root, denylist, rules, bundle: true }))).toEqual(['c.js:contact-phone-kr', 'c.js:denylist-term']);
  });

  it('pathPrefix 는 보고 경로와 폴더 접두어 허용 판정에 쓰인다', () => {
    const root = setup();
    mkdirSync(join(root, 'assets'));
    writeFileSync(join(root, 'assets', 'a.js'), 'var u="https://' + 'github.com/some-org";\n');
    const allowed = createRules({ urlHosts: ['dist/:github.com'] });
    expect(ids(scanDirectory({ root, denylist, rules: allowed, bundle: true, pathPrefix: 'dist/' }))).toEqual([]);
    expect(ids(scanDirectory({ root, denylist, rules: allowed, bundle: true }))).toEqual(['assets/a.js:infra-url']);
    expect(ids(scanDirectory({ root, denylist, rules, bundle: true, pathPrefix: 'dist/' }))).toEqual(['dist/assets/a.js:infra-url']);
  });

  it('pathPrefix 는 비어 있거나 `/` 로 끝나야 하고 `\\`·`..` 를 담을 수 없다', () => {
    const root = setup();
    for (const bad of ['dist', 'dist\\', 'a\\b/', '../', 'a/../b/', '/..']) {
      expect(() => scanDirectory({ root, denylist, rules, pathPrefix: bad }), bad).toThrow(/pathPrefix/);
    }
    for (const good of ['', 'dist/', 'a/b/']) {
      expect(() => scanDirectory({ root, denylist, rules, pathPrefix: good }), good).not.toThrow();
    }
  });

  it('크기 제한을 넘는 파일은 too-large', () => {
    const root = setup();
    writeFileSync(join(root, 'big.txt'), 'x'.repeat(100));
    expect(ids(scanDirectory({ root, denylist, rules, maxFileBytes: 10 }))).toEqual(['big.txt:too-large']);
  });

  it('심볼릭 링크·정션은 따라가지 않고 symlink 로 보고한다', (ctx) => {
    const outside = setup();
    writeFileSync(join(outside, 'leak.txt'), 'acme corp\n');
    const root = setup();
    try {
      symlinkSync(outside, join(root, 'lnk'), 'junction');
    } catch {
      ctx.skip();
      return;
    }
    expect(ids(scanDirectory({ root, denylist, rules }))).toEqual(['lnk:symlink']);
  });
});

describe('checkCsp', () => {
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self'" />`;
  it('connect-src self 를 담은 CSP meta 가 있으면 통과', () => {
    expect(checkCsp(`<html><head>${csp}</head></html>`)).toEqual([]);
  });
  it('CSP meta 가 없거나 connect-src self 가 없으면 build-missing-csp', () => {
    expect(checkCsp('<html><head></head></html>').map((f) => f.ruleId)).toEqual(['build-missing-csp']);
    const weak = `<meta http-equiv="Content-Security-Policy" content="default-src *" />`;
    expect(checkCsp(`<head>${weak}</head>`).map((f) => f.ruleId)).toEqual(['build-missing-csp']);
    expect(checkCsp(`<head><meta name="x" content="connect-src 'self'" /></head>`).map((f) => f.ruleId)).toEqual(['build-missing-csp']);
  });
  it('default-src·connect-src 에 self 외 출처가 섞이면 실패', () => {
    const extra = 'https:' + '//x';
    const withExtra = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' ${extra}" />`;
    expect(checkCsp(`<head>${withExtra}</head>`).map((f) => f.ruleId)).toEqual(['build-missing-csp']);
    const wideDefault = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' *; connect-src 'self'" />`;
    expect(checkCsp(`<head>${wideDefault}</head>`).map((f) => f.ruleId)).toEqual(['build-missing-csp']);
    const noDefault = `<meta http-equiv="Content-Security-Policy" content="connect-src 'self'" />`;
    expect(checkCsp(`<head>${noDefault}</head>`).map((f) => f.ruleId)).toEqual(['build-missing-csp']);
  });
});

describe('parseCsp', () => {
  it('지시어별 출처 목록으로 나눈다', () => {
    const p = parseCsp("default-src 'self';  connect-src 'self' blob: ; img-src 'self' data:");
    expect(p.get('default-src')).toEqual(["'self'"]);
    expect(p.get('connect-src')).toEqual(["'self'", 'blob:']);
    expect(p.get('img-src')).toEqual(["'self'", 'data:']);
  });
});
