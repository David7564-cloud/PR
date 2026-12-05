import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/en.json';
import ko from '@shared/i18n/ko.json';
import { JOB_IDS } from '../domain';
import { KNOWN_ERROR_CODES } from '../src/reason';

const ERROR_CODES = [...KNOWN_ERROR_CODES, 'other'];
const HEALTH = ['ok', 'failing', 'stale', 'no-data'];
const SLOTS = ['success', 'failed', 'missed', 'pending'];
const JUDGEMENTS = ['carried', 'review', 'not-carried'];
const TABS = ['snapshot', 'watchlist', 'automation'];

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
const mw = (dict: unknown) => (dict as { marketWatch: Dict }).marketWatch;

/** 이 데모의 핸들러·작업·이력이 돌려주는 오류 코드(소스에서 읽는다) + 라우터의 시뮬레이션 타임아웃. */
function codesInSource(): string[] {
  const files = ['state.ts', 'views.ts', 'handlers.ts', 'job-handlers.ts', 'jobs.ts', 'domain.ts', 'health.ts', 'generator.ts'];
  const found = new Set<string>(['SIMULATED_TIMEOUT']);
  for (const f of files) {
    const src = readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8');
    for (const re of [/MockApiError\('([A-Z_]+)'/g, /new Error\('([A-Z_]+)'\)/g, /return '([A-Z_]+)'/g, /error: '([A-Z_]+)'/g, /error = '([A-Z_]+)'/g]) {
      for (const m of src.matchAll(re)) found.add(m[1]);
    }
  }
  return [...found].sort();
}

describe('marketWatch 사전', () => {
  it('소스가 돌려주는 오류 코드는 모두 KNOWN_ERROR_CODES 에 있다', () => {
    const codes = codesInSource();
    expect(codes).toContain('NO_CANDIDATE');
    expect(codes).toContain('MISSED_RUN');
    expect(codes.filter((c) => !(KNOWN_ERROR_CODES as readonly string[]).includes(c))).toEqual([]);
  });
  for (const [name, dict] of [['ko', ko], ['en', en]] as const) {
    it(`${name}: 오류 코드·작업·헬스·회차·판정·탭 문구가 모두 있다`, () => {
      const d = mw(dict) as unknown as {
        errorCodes: Record<string, string>;
        jobs: Record<string, string>;
        health: { status: Record<string, string>; slot: Record<string, string> };
        judgement: Record<string, string>;
        tabs: Record<string, string>;
      };
      for (const k of ERROR_CODES) expect(d.errorCodes[k], k).toBeTruthy();
      for (const k of JOB_IDS) expect(d.jobs[k], k).toBeTruthy();
      for (const k of HEALTH) expect(d.health.status[k], k).toBeTruthy();
      for (const k of SLOTS) expect(d.health.slot[k], k).toBeTruthy();
      for (const k of JUDGEMENTS) expect(d.judgement[k], k).toBeTruthy();
      for (const k of TABS) expect(d.tabs[k], k).toBeTruthy();
    });
  }
  it('ko 와 en 은 같은 키, 같은 치환 변수를 쓴다', () => {
    const k = flatten(mw(ko));
    const e = flatten(mw(en));
    expect([...k.keys()].sort()).toEqual([...e.keys()].sort());
    const diff = [...k.entries()].filter(([key, v]) => placeholders(v).join(',') !== placeholders(e.get(key) ?? '').join(',')).map(([key]) => key);
    expect(diff).toEqual([]);
  });
});
