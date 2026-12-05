import { describe, expect, it } from 'vitest';
import { renderReport, reportFileName, summarize } from '@security/scanner/report';
import type { Finding } from '@security/scanner/scan';

const findings: Finding[] = [
  { file: 'a.ts', line: 1, ruleId: 'denylist-term', category: 'denylist', masked: 'a***' },
  { file: 'b.ts', line: 3, ruleId: 'denylist-term', category: 'denylist', masked: 'a***' },
  { file: 'b.ts', line: 9, ruleId: 'contact-email', category: 'contact', masked: 'k***' },
];

describe('summarize', () => {
  it('규칙별 건수·파일 수', () => {
    expect(summarize(findings)).toEqual([
      { ruleId: 'contact-email', category: 'contact', count: 1, files: 1 },
      { ruleId: 'denylist-term', category: 'denylist', count: 2, files: 2 },
    ]);
  });
});

describe('renderReport', () => {
  it('실제 값·마스킹 값·파일명을 쓰지 않는다', () => {
    const md = renderReport({ date: '2026-11-29', targets: ['src'], findings, warnings: ['remote 있음'] });
    expect(md).toContain('| denylist-term | denylist | 2 | 2 | 수정 필요 |');
    expect(md).toContain('remote 있음');
    expect(md).not.toContain('a***');
    expect(md).not.toContain('b.ts');
    expect(md).toContain('완전한 해결을 보장하지 않습니다');
  });
  it('발견 0건이면 PASS', () => {
    expect(renderReport({ date: '2026-11-29', targets: ['src'], findings: [], warnings: [] })).toContain('결과: PASS');
  });
});

describe('reportFileName', () => {
  it('--record 일 때만 날짜 보고서, 아니면 git 제외 로컬 파일', () => {
    expect(reportFileName('2026-11-29', true)).toBe('2026-11-29.md');
    expect(reportFileName('2026-11-29', false)).toBe('latest.local.md');
  });
});
