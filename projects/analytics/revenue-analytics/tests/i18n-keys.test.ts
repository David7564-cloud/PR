import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/en.json';
import ko from '@shared/i18n/ko.json';
import { GENRES } from '@synthetic/names';
import { ISSUE_KINDS } from '../domain';
import { TIERS } from '../insights';
import { KNOWN_ERROR_CODES } from '../src/reason';

// 핸들러·검증이 돌려주는 코드마다 화면 문구가 있어야 한다(코드가 늘면 여기 목록도 늘린다).
const ERROR_CODES = [...KNOWN_ERROR_CODES, 'other'];
const REASONS = ['column-count', 'invalid-date', 'out-of-range', 'unknown-content', 'unknown-channel', 'invalid-amount', 'invalid-units', 'unknown-payment', 'invalid-buyers', 'invalid-cancel'];
const FILE_ERRORS = ['empty', 'missing-columns', 'too-large', 'too-many-rows', 'unclosed-quote'];
const SOURCES = ['initial', 'upload', 'auto'];
const CAMPAIGN_KINDS = ['coupon', 'reward', 'featured'];
const EFFECT_STATUSES = ['ok', 'insufficient', 'running'];
const TABS = ['overview', 'partners', 'geo', 'payments', 'daily', 'new-content', 'campaigns', 'pipeline', 'report'];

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

describe('revenueAnalytics 사전', () => {
  for (const [name, dict] of [['ko', ko], ['en', en]] as const) {
    it(`${name}: API 오류 코드·검증 사유·파일 오류·경로·구간·캠페인·유형·탭 문구가 모두 있다`, () => {
      const ra = (dict as unknown as { revenueAnalytics: Dict }).revenueAnalytics as unknown as {
        errorCodes: Record<string, string>;
        issues: Record<string, string>;
        reasons: Record<string, string>;
        pipeline: { fileErrors: Record<string, string>; sources: Record<string, string> };
        tiers: Record<string, string>;
        campaigns: { kinds: Record<string, string>; statuses: Record<string, string> };
        contentTypes: Record<string, string>;
        tabs: Record<string, string>;
      };
      for (const k of ERROR_CODES) expect(ra.errorCodes[k], k).toBeTruthy();
      for (const k of ISSUE_KINDS) expect(ra.issues[k], k).toBeTruthy();
      for (const k of REASONS) expect(ra.reasons[k], k).toBeTruthy();
      for (const k of FILE_ERRORS) expect(ra.pipeline.fileErrors[k], k).toBeTruthy();
      for (const k of SOURCES) expect(ra.pipeline.sources[k], k).toBeTruthy();
      for (const k of TIERS) expect(ra.tiers[k], k).toBeTruthy();
      for (const k of CAMPAIGN_KINDS) expect(ra.campaigns.kinds[k], k).toBeTruthy();
      for (const k of EFFECT_STATUSES) expect(ra.campaigns.statuses[k], k).toBeTruthy();
      for (const k of GENRES) expect(ra.contentTypes[k], k).toBeTruthy();
      for (const k of TABS) expect(ra.tabs[k], k).toBeTruthy();
    });
  }

  it('ko 와 en 은 같은 키, 같은 치환 변수를 쓴다', () => {
    const k = flatten((ko as unknown as { revenueAnalytics: Dict }).revenueAnalytics);
    const e = flatten((en as unknown as { revenueAnalytics: Dict }).revenueAnalytics);
    expect([...k.keys()].sort()).toEqual([...e.keys()].sort());
    const diff = [...k.entries()].filter(([key, v]) => placeholders(v).join(',') !== placeholders(e.get(key) ?? '').join(',')).map(([key]) => key);
    expect(diff).toEqual([]);
  });
});
