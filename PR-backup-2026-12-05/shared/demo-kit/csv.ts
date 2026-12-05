export interface CsvColumn<T> { header: string; value: (row: T) => string | number | null | undefined }

/**
 * 스프레드시트가 수식으로 해석할 수 있는 시작. 문자열이면 앞에 ' 를 붙여 수식 주입을 막는다.
 * - 앞 공백(전각·NBSP 포함) 뒤의 = + - @ 와 전각 ＝ ＋ － ＠, 그리고 탭·CR 로 시작하는 값.
 * - 숫자 타입은 그대로 두지만 문자열 "-5" 는 "'-5" 가 된다(숫자로 내보내려면 number 로 넘긴다).
 */
const FORMULA_START = /^(?:[\t\r]|\s*[=+\-@＝＋－＠])/;

export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (typeof v === 'string' && FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** RFC 4180 CSV(줄바꿈 CRLF, 마지막 줄도 CRLF). BOM 은 downloadCsv 가 붙인다. */
export function toCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(c.value(row))).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/** 브라우저에서 CSV 를 내려받는다. 엑셀 한글 표시를 위해 UTF-8 BOM 을 붙인다. 외부 전송 없음(blob URL). */
export const REVOKE_AFTER_MS = 40_000;

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 바로 지우면 느린 환경(부하가 큰 테스트 실행 등)에서 다운로드가 시작되기 전에 URL 이 사라질 수 있어 넉넉히 기다린다.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
