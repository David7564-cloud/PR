import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/en.json';
import ko from '@shared/i18n/ko.json';
import { LANDING_LANGS } from '../content';
import { MANAGER_ERRORS } from '../domain';
import { KNOWN_ERROR_CODES } from '../src/reason';

type Dict = Record<string, unknown>;
function flatten(obj: Dict, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') for (const [kk, vv] of flatten(v as Dict, key)) out.set(kk, vv);
    else out.set(key, String(v));
  }
  return out;
}
const placeholders = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const pl = (dict: unknown) => (dict as { partnerLanding: Dict }).partnerLanding;

/** 이 데모의 핸들러가 돌려주는 오류 코드(소스에서 읽는다) + 라우터의 시뮬레이션 타임아웃. */
function codesInSource(): string[] {
  const found = new Set<string>(['SIMULATED_TIMEOUT']);
  for (const f of ['state.ts', 'handlers.ts', 'domain.ts', 'generator.ts']) {
    const src = readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8');
    for (const m of src.matchAll(/MockApiError\('([A-Z_]+)'/g)) found.add(m[1]);
  }
  return [...found].sort();
}

describe('partnerLanding 사전', () => {
  it('소스가 돌려주는 오류 코드는 모두 KNOWN_ERROR_CODES 에 있다', () => {
    const codes = codesInSource();
    expect(codes).toContain('INVALID_STATE');
    expect(codes.filter((c) => !(KNOWN_ERROR_CODES as readonly string[]).includes(c))).toEqual([]);
  });
  for (const [name, dict] of [['ko', ko], ['en', en]] as const) {
    it(`${name}: 오류 코드·다음 할 일·이름 오류·언어 이름 문구가 모두 있다`, () => {
      const d = pl(dict) as Record<string, Record<string, unknown>>;
      for (const k of [...KNOWN_ERROR_CODES, 'other']) {
        expect(d.errorCodes[k], k).toBeTruthy();
        expect(d.nextStep[k], k).toBeTruthy();
      }
      const qr = d.qr as { errors: Record<string, string> };
      for (const k of MANAGER_ERRORS) expect(qr.errors[k], k).toBeTruthy();
      for (const k of LANDING_LANGS) expect(d.langNames[k], k).toBeTruthy();
    });
  }
  it('ko 와 en 은 같은 키, 같은 치환 변수를 쓴다', () => {
    const k = flatten(pl(ko));
    const e = flatten(pl(en));
    expect([...k.keys()].sort()).toEqual([...e.keys()].sort());
    const diff = [...k.entries()].filter(([key, v]) => placeholders(v).join(',') !== placeholders(e.get(key) ?? '').join(',')).map(([key]) => key);
    expect(diff).toEqual([]);
  });
  it('사이트 사전에는 일본어·중국어 문구가 없다(랜딩 4개 언어 문구는 content.ts 에만)', () => {
    const all = [...flatten(pl(ko)).values(), ...flatten(pl(en)).values()].join('\n');
    expect(all).not.toMatch(/[぀-ヿ]/);
    expect(all).not.toMatch(/[一-鿿]/);
  });
});
