import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/en.json';
import ko from '@shared/i18n/ko.json';
import { MAIL_LANGS, SOURCES, STATUSES } from '../domain';
import { KNOWN_ERROR_CODES } from '../src/reason';

const ERROR_CODES = [...KNOWN_ERROR_CODES, 'other'];
const JOBS = ['collect', 'send-queue'];
const RUN_STATUSES = ['queued', 'running', 'retrying', 'success', 'failed'];
const FIELD_ERRORS = ['required', 'too-long', 'invalid-email', 'invalid-language', 'out-of-range', 'invalid', 'unchanged'];

type Dict = Record<string, unknown>;

/** 중첩 사전을 'a.b.c' → 값 으로 편다. */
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
const po = (dict: unknown) => (dict as { partnerOutreach: Dict }).partnerOutreach;

/** 이 데모의 핸들러가 돌려주는 오류 코드(소스에서 읽는다) + 라우터의 시뮬레이션 타임아웃. */
function codesInSource(): string[] {
  const files = ['state.ts', 'handlers.ts', 'queue-handlers.ts', 'domain.ts', 'drafting.ts', 'generator.ts', 'simulate.ts'];
  const found = new Set<string>(['SIMULATED_TIMEOUT']);
  for (const f of files) {
    const src = readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8');
    for (const m of src.matchAll(/MockApiError\('([A-Z_]+)'/g)) found.add(m[1]);
  }
  return [...found].sort();
}

describe('partnerOutreach 사전', () => {
  it('소스가 돌려주는 오류 코드는 모두 KNOWN_ERROR_CODES 에 있다', () => {
    const codes = codesInSource();
    expect(codes).toContain('NO_CONTACT');
    expect(codes).toContain('INVALID_OUTPUT');
    expect(codes.filter((c) => !(KNOWN_ERROR_CODES as readonly string[]).includes(c))).toEqual([]);
  });
  for (const [name, dict] of [['ko', ko], ['en', en]] as const) {
    it(`${name}: 오류 코드·다음 할 일·상태·소스·언어·작업·필드 오류 문구가 모두 있다`, () => {
      const d = po(dict) as unknown as Record<string, Record<string, unknown>>;
      for (const k of ERROR_CODES) {
        expect(d.errorCodes[k], k).toBeTruthy();
        expect(d.nextStep[k], k).toBeTruthy();
      }
      for (const k of STATUSES) expect(d.statuses[k], k).toBeTruthy();
      for (const k of SOURCES) expect(d.sources[k], k).toBeTruthy();
      for (const k of MAIL_LANGS) expect(d.langs[k], k).toBeTruthy();
      for (const k of FIELD_ERRORS) expect(d.errors[k], k).toBeTruthy();
      const runs = d.runs as { jobs: Record<string, string>; status: Record<string, string> };
      for (const k of JOBS) expect(runs.jobs[k], k).toBeTruthy();
      for (const k of RUN_STATUSES) expect(runs.status[k], k).toBeTruthy();
    });
  }
  it('ko 와 en 은 같은 키, 같은 치환 변수를 쓴다', () => {
    const k = flatten(po(ko));
    const e = flatten(po(en));
    expect([...k.keys()].sort()).toEqual([...e.keys()].sort());
    const diff = [...k.entries()].filter(([key, v]) => placeholders(v).join(',') !== placeholders(e.get(key) ?? '').join(',')).map(([key]) => key);
    expect(diff).toEqual([]);
  });
  it('사이트 사전에는 일본어·중국어 문구가 없다(초안 문구는 templates.ts 에만)', () => {
    const all = [...flatten(po(ko)).values(), ...flatten(po(en)).values()].join('\n');
    expect(all).not.toMatch(/[぀-ヿ]/);
    expect(all).not.toMatch(/[一-鿿]/);
  });
});
