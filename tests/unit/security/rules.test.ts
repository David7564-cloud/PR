import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseUrlAllowlist } from '@security/scanner/allowlist';
import { createRules, rulesFor, type Rule } from '@security/scanner/rules';

const rules = createRules({ urlHosts: ['registry.npmjs.org', 'package-lock.json:github.com'], ticketPrefixes: ['DEMO', 'ISO'] });
const hitsWith = (rs: Rule[], text: string, file = 'x.md', bundle = false) =>
  rulesFor(rs, file, bundle).flatMap((r: Rule) => [...text.matchAll(r.pattern)].filter((m) => !r.allow?.(m[0], file)).map(() => r.id));
const hits = (text: string, file?: string) => hitsWith(rules, text, file);
const bundleHits = (text: string, file = 'assets/index.js') => hitsWith(rules, text, file, true);

describe('시크릿', () => {
  it('AWS 키·토큰·개인키·할당문을 잡는다', () => {
    expect(hits('key ' + 'AKIA' + 'ABCDEFGHIJKLMNOP')).toContain('secret-aws-key');
    expect(hits('gh' + 'p_' + 'a'.repeat(36))).toContain('secret-provider-token');
    expect(hits('Authorization: Bear' + 'er ' + 'x'.repeat(24))).toContain('secret-bearer');
    expect(hits('-----BEGIN RSA ' + 'PRIVATE KEY-----')).toContain('secret-private-key');
    expect(hits('pass' + 'word = "' + 'hunter22xyz' + '"')).toContain('secret-assignment');
  });
  it('접두·접미가 붙은 키 이름과 JSON 키도 할당문으로 잡는다', () => {
    expect(hits('client_' + 'secret: "' + 'abcd1234efgh' + '"')).toContain('secret-assignment');
    expect(hits('DB_PASS' + 'WORD="' + 'abcd1234efgh' + '"')).toContain('secret-assignment');
    expect(hits('access' + 'Token = "' + 'abcd1234efgh' + '"')).toContain('secret-assignment');
    expect(hits('"api' + '_key": "' + 'abcd1234efgh' + '"')).toContain('secret-assignment');
  });
  it('따옴표 없는 env 할당을 잡는다', () => {
    expect(hits('API_' + 'KEY=' + 'abcd1234efgh5678')).toContain('secret-env');
    expect(hits('const API_' + 'KEY = process.env.X')).not.toContain('secret-env');
  });
  it('gh*_ 토큰·JWT·Atlassian 토큰', () => {
    expect(hits('gh' + 'o_' + 'a'.repeat(36))).toContain('secret-provider-token');
    expect(hits('gh' + 's_' + 'a'.repeat(36))).toContain('secret-provider-token');
    expect(hits('ey' + 'JhbGciOiJIUzI1NiJ9' + '.ey' + 'JzdWIiOiIxMjM0NTY3ODkwIn0' + '.abcdefghijk')).toContain('secret-provider-token');
    expect(hits('ATA' + 'TT3xFfGF0' + 'a'.repeat(40))).toContain('secret-provider-token');
  });
});

describe('연락처', () => {
  it('example 도메인 외 이메일을 잡는다', () => {
    expect(hits('kim' + '@' + 'corp-mail.test')).toContain('contact-email');
    expect(hits('KIM' + '@' + 'CORP-MAIL.TEST')).toContain('contact-email');
    expect(hits('demo.manager.a' + '@' + 'example.com')).not.toContain('contact-email');
    expect(hits('noreply' + '@' + 'anthropic.com')).not.toContain('contact-email');
  });
  it('전화번호·주민번호 형식', () => {
    expect(hits('010' + '-1234-' + '5678')).toContain('contact-phone-kr');
    expect(hits('900101' + '-' + '1234567')).toContain('contact-rrn');
  });
  it('국가번호·공백·점 구분 전화번호', () => {
    expect(hits('+82' + '-10-1234-' + '5678')).toContain('contact-phone-kr');
    expect(hits('010' + ' 1234 ' + '5678')).toContain('contact-phone-kr');
    expect(hits('010' + '.1234.' + '5678')).toContain('contact-phone-kr');
  });
  it('GitHub no-reply 커밋 주소(정확한 형식)는 연락처로 보지 않는다', () => {
    expect(hits('1234567+david' + '@' + 'users.noreply.github.com')).not.toContain('contact-email');
    expect(hits('david' + '@' + 'users.noreply.github.com')).not.toContain('contact-email');
    expect(hits('david' + '@' + 'noreply.github.com')).toContain('contact-email');
    expect(hits('david' + '@' + 'users.noreply.github.com' + '.evil.test')).toContain('contact-email');
    expect(hits('-david' + '@' + 'users.noreply.github.com')).toContain('contact-email');
  });
});

describe('인프라', () => {
  it('IP·URL·내부 호스트·경로', () => {
    expect(hits('10.' + '1.2.3')).toContain('infra-ipv4');
    expect(hits('127.' + '0.0.1')).not.toContain('infra-ipv4');
    expect(hits('http' + '://intra.' + 'corp-site.test/x')).toContain('infra-url');
    expect(hits('http' + '://localhost:4173/')).not.toContain('infra-url');
    expect(hits('https' + '://registry.npmjs.org/react')).not.toContain('infra-url');
    expect(hits('build' + '.corp')).toContain('infra-internal-host');
    expect(hits('build' + '.corp.acme.test')).toContain('infra-internal-host');
    expect(hits('inventory-map' + '.local.md')).not.toContain('infra-internal-host');
    expect(hits('slot ' + 'dev' + '07')).toContain('infra-env-host');
    expect(hits('C' + ':\\' + 'Work\\' + 'proj\\')).toContain('infra-windows-path');
    expect(hits('/' + 'Us' + 'ers/kim/proj')).toContain('infra-user-home');
  });
  it('대문자·ws·ftp 스킴 URL, 사용자 정보가 든 URL 은 허용 호스트여도 잡는다', () => {
    expect(hits('HTTP' + '://intra.' + 'acme.test/x')).toContain('infra-url');
    expect(hits('wss' + '://intra.' + 'acme.test/x')).toContain('infra-url');
    expect(hits('ftp' + '://files.' + 'acme.test/x')).toContain('infra-url');
    expect(hits('https://' + 'u:p4ss' + '@registry.npmjs.org/a')).toContain('infra-url');
    expect(hits('https://' + 'tok' + 'en' + '@registry.npmjs.org/a')).toContain('infra-url');
  });
  it('일반 소스·문서에서는 내부 호스트를 엄격하게 잡는다', () => {
    expect(hits('db01.prod' + '.internal')).toContain('infra-internal-host');
    expect(hits('(build' + '.corp)')).toContain('infra-internal-host');
    expect(hits('a' + '.corp, b' + '.corp').filter((id) => id === 'infra-internal-host')).toHaveLength(2);
    expect(hits('build' + '.corp')).toContain('infra-internal-host');
    expect(hits('wiki' + '.intra/x')).toContain('infra-internal-host');
    expect(hits('x' + '.corp.domain')).toContain('infra-internal-host');
    expect(hits('r' + '.internal)')).toContain('infra-internal-host');
  });
  it('번들 코드(dist·*.min.js)에서만 JS 속성 접근 문맥을 제외한다', () => {
    expect(bundleHits('r' + '.internal)')).not.toContain('infra-internal-host');
    expect(bundleHits('this' + '.internal=a')).not.toContain('infra-internal-host');
    expect(bundleHits('e' + '.internal&&')).not.toContain('infra-internal-host');
    expect(bundleHits('n.r' + '.internal')).not.toContain('infra-internal-host');
    expect(hits('r' + '.internal)', 'vendor/lib.min.js')).not.toContain('infra-internal-host');
    expect(bundleHits('"https://' + 'db01.prod' + '.internal/x"')).toContain('infra-url');
    expect(bundleHits('build' + '.corp')).toContain('infra-internal-host');
  });
  it('번들 모드는 시크릿·연락처·URL·IPv4·번들용 내부 호스트 규칙만 쓴다', () => {
    const bundleIds = new Set(rulesFor(rules, 'assets/index.js', true).map((r) => r.id));
    const sourceIds = new Set(rulesFor(rules, 'src/a.ts').map((r) => r.id));
    expect([...bundleIds].sort()).toEqual(
      [
        ...rules.filter((r) => r.category === 'secret' || r.category === 'contact').map((r) => r.id),
        'infra-url', 'infra-ipv4', 'infra-internal-host',
      ].sort(),
    );
    expect(rulesFor(rules, 'vendor/lib.min.js').map((r) => r.id).sort()).toEqual([...bundleIds].sort());
    for (const id of ['business-package-id', 'business-ticket-key', 'business-wiki-page', 'infra-windows-path', 'infra-unc-path', 'infra-user-home', 'infra-env-host', 'infra-project-dir']) {
      expect(bundleIds.has(id), id).toBe(false);
      expect(sourceIds.has(id), id).toBe(true);
    }
  });
  it('번들 모드: minifier 식별자·정규식 문자열 오탐은 넘기고 시크릿·연락처·URL·IP 는 잡는다', () => {
    expect(bundleHits('delete C' + 'n.animationend.animation')).toEqual([]);
    expect(bundleHits('"((\\\\' + 'd\\\\d[2468][048]"')).toEqual([]);
    expect(bundleHits('key ' + 'AKIA' + 'ABCDEFGHIJKLMNOP')).toContain('secret-aws-key');
    expect(bundleHits('mail ' + 'someone' + '@' + 'corp-mail.test')).toContain('contact-email');
    expect(bundleHits('"https://' + 'files.acme.test/x"')).toContain('infra-url');
    expect(bundleHits('10.12' + '.3.4')).toContain('infra-ipv4');
    // 소스 모드는 그대로 엄격하다
    expect(hits('delete C' + 'n.animationend.animation', 'src/a.ts')).toContain('business-package-id');
  });
  it('host:port 형식 허용 항목은 전역 호스트로 본다', () => {
    const rs = createRules({ urlHosts: ['files.acme.test' + ':8443'] });
    expect(hitsWith(rs, 'https://' + 'files.acme.test:8443/x', 'docs/a.md')).not.toContain('infra-url');
    expect(hitsWith(rs, 'https://' + 'other.acme.test/x', 'docs/a.md')).toContain('infra-url');
  });
  it('파일 한정 허용 호스트는 그 파일에서만 허용된다', () => {
    const url = 'https://' + 'github.com/some-org/repo';
    expect(hits(url, 'package-lock.json')).not.toContain('infra-url');
    expect(hits(url, 'docs/notes.md')).toContain('infra-url');
  });
  it('공백 포함·끝 구분자 없는 Windows 경로, UNC, 소문자 사용자 폴더, 프로젝트 폴더 형식', () => {
    expect(hits('C' + ':\\' + 'Team Share\\' + 'x')).toContain('infra-windows-path');
    expect(hits('D' + ':\\' + 'Projects')).toContain('infra-windows-path');
    expect(hits('D' + ':/' + 'Projects')).toContain('infra-windows-path');
    expect(hits('\\\\' + 'fileserver\\' + 'team\\' + 'doc')).toContain('infra-unc-path');
    expect(hits('c' + ':\\' + 'users\\' + 'kim')).toContain('infra-user-home');
    expect(hits('/' + 'users/' + 'kim/x')).toContain('infra-user-home');
    expect(hits('C' + '--Us' + 'ers-kim')).toContain('infra-project-dir');
    expect(hits('http' + '://localhost/')).not.toContain('infra-windows-path');
  });
});

describe('업무 식별자', () => {
  it('패키지명·티켓 키·위키 페이지', () => {
    expect(hits('com' + '.acme.game')).toContain('business-package-id');
    expect(hits('com' + '.example.demo')).not.toContain('business-package-id');
    expect(hits('PROJ' + '-12345')).toContain('business-ticket-key');
    expect(hits('DEMO' + '-001')).not.toContain('business-ticket-key');
    expect(hits('ISO' + '-8601')).not.toContain('business-ticket-key');
    expect(hits('page' + 'Id=' + '123456')).toContain('business-wiki-page');
  });
  it('대소문자 혼합·추가 접두어 패키지명, example 이 일부인 이름은 허용하지 않는다', () => {
    expect(hits('com' + '.Studio.GameName')).toContain('business-package-id');
    expect(hits('org' + '.studio.game')).toContain('business-package-id');
    expect(hits('jp' + '.studio.game')).toContain('business-package-id');
    expect(hits('com' + '.examplecorp.game')).toContain('business-package-id');
  });
  it('티켓 접두어 허용 목록은 주입받는다(기본은 허용 없음)', () => {
    expect(hitsWith(createRules({ urlHosts: [] }), 'DEMO' + '-001')).toContain('business-ticket-key');
  });
});

describe('폴더 접두어 허용 호스트', () => {
  const url = 'https://' + 'github.com/some-org';
  const rs = createRules({ urlHosts: ['dist/:github.com', 'shared/content/profile.json:github.com'] });
  it('`<폴더>/:<host>` 는 그 폴더 아래 모든 파일에서 허용한다', () => {
    expect(hitsWith(rs, url, 'dist/assets/index-abc.js', true)).not.toContain('infra-url');
    expect(hitsWith(rs, url, 'dist/index.html')).not.toContain('infra-url');
  });
  it('접두어 밖의 파일에서는 허용하지 않는다', () => {
    expect(hitsWith(rs, url, 'apps/portfolio/src/x.ts')).toContain('infra-url');
    expect(hitsWith(rs, url, 'distribution/a.js')).toContain('infra-url');
    expect(hitsWith(rs, url, 'src/dist/a.js')).toContain('infra-url');
  });
  it('정확한 파일 항목은 그대로 그 파일에서만 허용한다', () => {
    expect(hitsWith(rs, url, 'shared/content/profile.json')).not.toContain('infra-url');
    expect(hitsWith(rs, url, 'shared/content/profile.json.bak')).toContain('infra-url');
  });
  it('접두어 항목의 호스트가 다르면 허용하지 않는다', () => {
    expect(hitsWith(rs, 'https://' + 'files.acme.test/x', 'dist/assets/a.js', true)).toContain('infra-url');
  });
});

describe('정확한 URL 허용', () => {
  const profile = 'https://' + 'github.com' + '/David7564-cloud';
  const rs = createRules({ urlHosts: [], exactUrls: [profile] });
  it('프로필 URL 은 어느 파일·번들에서도 통과한다(끝 슬래시 포함)', () => {
    expect(hitsWith(rs, profile, 'apps/x.ts')).not.toContain('infra-url');
    expect(hitsWith(rs, profile, 'dist/assets/i.js', true)).not.toContain('infra-url');
    expect(hitsWith(rs, profile + '/', 'apps/x.ts')).not.toContain('infra-url');
  });
  it('다른 계정·하위 도메인·하위 경로는 막는다', () => {
    expect(hitsWith(rs, 'https://' + 'github.com' + '/someone-else', 'apps/x.ts')).toContain('infra-url');
    expect(hitsWith(rs, 'https://' + 'gist.github.com' + '/x', 'dist/assets/i.js', true)).toContain('infra-url');
    expect(hitsWith(rs, profile + '/repo', 'apps/x.ts')).toContain('infra-url');
    expect(hitsWith(rs, profile + '/repo', 'dist/assets/i.js', true)).toContain('infra-url');
  });
  it('url 줄 파서는 호스트 항목과 분리한다', () => {
    expect(parseUrlAllowlist(['a.test', 'url ' + profile, 'x/:b.test'])).toEqual({ urlHosts: ['a.test', 'x/:b.test'], exactUrls: [profile] });
  });
});

describe('허용 목록 파일', () => {
  const read = (f: string) =>
    readFileSync(f, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  it('github.com 은 전역 허용이 아니다', () => {
    expect(read('security/url-allowlist.txt')).not.toContain('github.com');
    expect(read('security/url-allowlist.txt')).toContain('package-lock.json:github.com');
  });
  it('github.com(하위 도메인 포함)을 여는 항목은 package-lock.json 한 줄뿐이다', () => {
    const hostOf = (entry: string) => {
      const m = /^url\s+(\S+)$/.exec(entry);
      if (m) return null; // url 항목은 아래에서 따로 확인
      const cut = entry.lastIndexOf(':');
      if (cut > 0 && /^\d+$/.test(entry.slice(cut + 1))) return entry.slice(0, cut); // host:port
      return cut > 0 ? entry.slice(cut + 1) : entry; // file:host, dir/:host, host
    };
    const gh = read('security/url-allowlist.txt').filter((e) => {
      const h = hostOf(e);
      return h !== null && (h === 'github.com' || h.endsWith('.github.com'));
    });
    expect(gh).toEqual(['package-lock.json:github.com']);
  });
  it('url 항목은 공개 프로필 URL 과 공개 포트폴리오 정본 URL 두 개뿐이다', () => {
    const urls = read('security/url-allowlist.txt').filter((e) => /^url\s/.test(e));
    expect(urls).toEqual([
      'url ' + 'https://' + 'github.com' + '/David7564-cloud',
      'url ' + 'https://' + 'david7564-cloud.github.io' + '/PR',
    ]);
  });
  it('티켓 접두어 허용 목록 파일이 기존 접두어를 담는다', () => {
    expect(read('security/ticket-prefix-allowlist.txt')).toEqual(['DEMO', 'ISO', 'RFC', 'SHA', 'UTF', 'CVE', 'WCAG', 'TLS', 'ES']);
  });
});
