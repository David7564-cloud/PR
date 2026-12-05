import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findColors, findExact, findTerms, loadDenylist, normalizeText, parseDenylist } from '@security/scanner/denylist';

describe('exact: 단어 경계 항목', () => {
  const d = parseDenylist('exact:One  Foo\nacme corp', 'test');
  it('따로 저장하고 일반 항목과 섞지 않는다', () => {
    expect(d.exact).toEqual(['one foo']);
    expect(d.terms).toEqual(['acmecorp']);
  });
  it('구분자가 있고 앞뒤가 문자·숫자가 아닐 때만 찾는다', () => {
    for (const s of ['ONE Foo', 'one-foo', 'one_foo', '(One Foo)', 'ONE' + '&nb' + 'sp;' + 'Foo', 'ONE Foo', 'ONE​Foo', 'ONE\nFoo', 'ＯＮＥ Foo']) {
      expect(findExact(s, d)).toEqual(['one foo']);
    }
    for (const s of ['done foo', 'phone foo', 'onefoo', 'one foot', 'one2 foo']) {
      expect(findExact(s, d)).toEqual([]);
    }
  });
  it('정규식 메타문자를 그대로 비교한다', () => {
    const m = parseDenylist('exact:a.b (c)', 'test');
    expect(findExact('x a.b (c) y', m)).toEqual(['a.b (c)']);
    expect(findExact('x aXb (c) y', m)).toEqual([]);
  });
  it('구문이 비어 있으면 오류', () => {
    expect(() => parseDenylist('exact:', 'test')).toThrow(/exact/);
    expect(() => parseDenylist('exact:  - ', 'test')).toThrow(/exact/);
  });
});

describe('normalizeText', () => {
  it('NFKC·소문자·공백/구분자 제거', () => {
    expect(normalizeText('ＡＣＭＥ  Corp')).toBe('acmecorp');
    expect(normalizeText('Zz-Brand_Name')).toBe('zzbrandname');
  });
  it('문자·숫자 외 모든 문자와 공백 엔티티를 제거한다', () => {
    expect(normalizeText('Acme​Corp')).toBe('acmecorp');
    expect(normalizeText('Acme' + '&nb' + 'sp;' + 'Corp')).toBe('acmecorp');
    expect(normalizeText('Acme' + '&#1' + '60;' + 'Corp')).toBe('acmecorp');
    expect(normalizeText("Acme{' '}Corp")).toBe('acmecorp');
    expect(normalizeText('Acme/Corp')).toBe('acmecorp');
    expect(normalizeText('에이크미 소개')).toBe('에이크미소개');
  });
});

describe('parseDenylist', () => {
  it('주석·빈 줄을 건너뛰고 색상을 분리한다', () => {
    const d = parseDenylist('# 주석\n\nAcme Corp\ncolor:#AA11BB\nzz brand\nAcme Corp\n', 'test');
    expect(d.terms).toEqual(['acmecorp', 'zzbrand']);
    expect(d.colors).toEqual(['#aa11bb']);
    expect(d.source).toBe('test');
  });
});

describe('findTerms / findColors', () => {
  const d = parseDenylist('acme corp\ncolor:#aa11bb', 'test');
  it('띄어쓰기·대소문자가 달라도 찾는다', () => {
    expect(findTerms('We met ACME-corp today', d)).toEqual(['acmecorp']);
    expect(findTerms('nothing here', d)).toEqual([]);
  });
  it('색상 hex 를 대소문자 무시로 찾는다', () => {
    expect(findColors('color: #AA11BB;', d)).toEqual(['#aa11bb']);
  });
});

describe('loadDenylist', () => {
  const dir = mkdtempSync(join(tmpdir(), 'denylist-'));
  it('파일이 없으면 null', () => {
    expect(loadDenylist('Z' + ':/no/such/denylist.txt')).toBeNull();
  });
  it('정상 파일을 읽는다', () => {
    const p = join(dir, 'ok.txt');
    writeFileSync(p, 'acme corp\n');
    expect(loadDenylist(p)?.terms).toEqual(['acmecorp']);
  });
  it('UTF-16 등 UTF-8 이 아닌 파일은 오류', () => {
    const p = join(dir, 'utf16.txt');
    writeFileSync(p, Buffer.from('﻿acme corp\n', 'utf16le'));
    expect(() => loadDenylist(p)).toThrow(/UTF-8/);
  });
  it('깨진 바이트(U+FFFD)가 있으면 오류', () => {
    const p = join(dir, 'cp949.txt');
    writeFileSync(p, Buffer.from([0xbf, 0xa1, 0xc0, 0xcc, 0x0a]));
    expect(() => loadDenylist(p)).toThrow(/UTF-8/);
  });
  it('exact 항목만 있어도 비어 있지 않은 목록이다', () => {
    const p = join(dir, 'exact-only.txt');
    writeFileSync(p, 'exact:one foo\n');
    expect(loadDenylist(p)?.exact).toEqual(['one foo']);
  });
  it('항목이 0개면 오류', () => {
    const p = join(dir, 'empty.txt');
    writeFileSync(p, '# 주석만\n\n');
    expect(() => loadDenylist(p)).toThrow(/비어/);
  });
});
