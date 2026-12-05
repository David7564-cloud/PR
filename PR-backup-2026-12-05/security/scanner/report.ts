import type { Finding } from './scan';

export interface SummaryRow {
  ruleId: string;
  category: string;
  count: number;
  files: number;
}

export function summarize(findings: Finding[]): SummaryRow[] {
  const map = new Map<string, { category: string; count: number; files: Set<string> }>();
  for (const f of findings) {
    const row = map.get(f.ruleId) ?? { category: f.category, count: 0, files: new Set<string>() };
    row.count += 1;
    row.files.add(f.file);
    map.set(f.ruleId, row);
  }
  return [...map.entries()]
    .map(([ruleId, r]) => ({ ruleId, category: r.category, count: r.count, files: r.files.size }))
    .sort((a, b) => a.ruleId.localeCompare(b.ruleId));
}

export interface ReportInput {
  date: string;
  targets: string[];
  findings: Finding[];
  warnings: string[];
}

/** 보고서에는 값·마스킹 값·파일명을 쓰지 않는다. */
export function renderReport(input: ReportInput): string {
  const rows = summarize(input.findings);
  const lines = [
    `# 보안 검사 보고서 — ${input.date}`,
    '',
    `- 대상: ${input.targets.join(', ')}`,
    `- 결과: ${input.findings.length === 0 ? 'PASS' : `FAIL (${input.findings.length}건)`}`,
    '- 실제 값은 기록하지 않습니다. 유형·건수·파일 수·조치 여부만 기록합니다.',
    '- 자동 검사 통과는 기밀·지식재산권 문제의 완전한 해결을 보장하지 않습니다. 공개 전 수동 검토가 필요합니다.',
    '',
    '| 규칙 | 분류 | 건수 | 파일 수 | 조치 |',
    '|---|---|---|---|---|',
    ...(rows.length ? rows.map((r) => `| ${r.ruleId} | ${r.category} | ${r.count} | ${r.files} | 수정 필요 |`) : ['| - | - | 0 | 0 | - |']),
    '',
    '## 경고',
    '',
    ...(input.warnings.length ? input.warnings.map((w) => `- ${w}`) : ['- 없음']),
    '',
  ];
  return lines.join('\n');
}

/**
 * 보고서 파일 이름. 기록용(`--record`, security-check.bat)일 때만 날짜 파일을 쓰고,
 * 평소 실행은 git 에서 제외되는 `latest.local.md` 에 덮어써 작업 트리를 더럽히지 않는다.
 */
export function reportFileName(date: string, record: boolean): string {
  return record ? `${date}.md` : 'latest.local.md';
}
