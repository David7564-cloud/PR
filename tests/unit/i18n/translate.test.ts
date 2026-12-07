import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/en.json';
import ko from '@shared/i18n/ko.json';
import { flattenKeys, translate } from '@shared/i18n/translate';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (name === 'node_modules' || name === 'generated') return [];
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

/** 코드의 t('...') / t("...") / t(`...`) 리터럴 키. `${}` 가 든 템플릿은 앞부분(prefix)만 돌려준다. */
function usedKeys(): { exact: Set<string>; prefixes: Set<string> } {
  const exact = new Set<string>();
  const prefixes = new Set<string>();
  for (const file of [...sourceFiles('apps'), ...sourceFiles('shared'), ...sourceFiles('projects')]) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bt\(\s*(['"`])((?:(?!\1)[^\\\n])*)\1/g)) {
      const key = m[2];
      const dyn = key.indexOf('${');
      if (dyn === -1) exact.add(key);
      else if (dyn > 0) prefixes.add(key.slice(0, dyn));
    }
  }
  return { exact, prefixes };
}

describe('i18n', () => {
  it('ko 와 en 의 키 집합이 같다', () => {
    expect(flattenKeys(en).sort()).toEqual(flattenKeys(ko).sort());
  });
  it('모든 값이 비어 있지 않다', () => {
    for (const k of flattenKeys(ko)) {
      expect(translate('ko', k), k).not.toBe('');
      expect(translate('en', k), k).not.toBe('');
    }
  });
  it('변수 치환과 키 폴백', () => {
    expect(translate('ko', 'banner.synthetic', { seed: 42 })).toContain('42');
    expect(translate('en', 'no.such.key')).toBe('no.such.key');
  });
  it('코드가 쓰는 모든 정적 키가 두 사전에 있다', () => {
    const { exact, prefixes } = usedKeys();
    expect(exact.size).toBeGreaterThan(50);
    const koKeys = flattenKeys(ko);
    const enKeys = new Set(flattenKeys(en));
    const missing = [...exact].filter((k) => !koKeys.includes(k) || !enKeys.has(k));
    expect(missing).toEqual([]);
    const deadPrefixes = [...prefixes].filter((p) => !koKeys.some((k) => k.startsWith(p)));
    expect(deadPrefixes).toEqual([]);
  });
  it('언어 버튼의 접근 이름은 보이는 글자를 포함한다', () => {
    for (const lang of ['ko', 'en'] as const) {
      expect(translate(lang, 'nav.switchLangLabel')).toContain(translate(lang, 'nav.switchLang'));
    }
  });
  it('본인 제공 근거는 다른 화면과 같은 용어를 쓴다', () => {
    expect(translate('ko', 'status.evidence.self-reported')).toBe('본인 제공');
    expect(translate('en', 'status.evidence.self-reported')).toBe('Self-reported');
  });
});

describe('사전 문구 표기', () => {
  // em dash 는 화면 문구에 쓰지 않는다(빈 값은 '-'). 글자를 직접 쓰지 않고 코드값으로 찾는다.
  const EM_DASH = String.fromCharCode(0x2014);
  it.each([
    ['ko', ko],
    ['en', en],
  ] as const)('%s: 값에 em dash 가 없다', (_lang, dict) => {
    const values = (function walk(o: unknown, path: string): [string, string][] {
      if (typeof o === 'string') return [[path, o]];
      if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => walk(v, path ? `${path}.${k}` : k));
      return [];
    })(dict, '');
    expect(values.filter(([, v]) => v.includes(EM_DASH)).map(([k]) => k)).toEqual([]);
  });
});
