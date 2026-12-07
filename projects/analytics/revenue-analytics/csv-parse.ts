import { CSV_COLUMNS, MAX_UPLOAD_CHARS, MAX_UPLOAD_ROWS, type FileError, type RawRecord } from './domain';

export interface CsvLines {
  rows: string[][];
  /** rows[i] 가 시작하는 파일의 실제 줄 번호(1부터). 빈 줄·따옴표 안 줄바꿈을 센다. */
  lines: number[];
  /** 따옴표가 닫히지 않은 채 파일이 끝났는지 */
  unclosedQuote: boolean;
}

const CR = '\r';
const LF = '\n';

/** RFC 4180 CSV 파서. BOM 제거, 따옴표 안의 쉼표·줄바꿈·"" 처리, CRLF/LF 모두 허용, 빈 줄은 건너뛴다. 행마다 시작 줄 번호를 함께 돌려준다. */
export function parseCsvLines(text: string): CsvLines {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  const lines: number[] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  const endRow = () => {
    row.push(cell);
    cell = '';
    if (!(row.length === 1 && row[0] === '')) {
      rows.push(row);
      lines.push(rowLine);
    }
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else {
        cell += ch;
        // 따옴표 안 줄바꿈도 파일의 줄 수에 센다(CRLF 는 한 줄).
        if (ch === LF || (ch === CR && src[i + 1] !== LF)) line += 1;
      }
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === CR || ch === LF) {
      if (ch === CR && src[i + 1] === LF) i += 1;
      endRow();
      line += 1;
      rowLine = line;
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0 || quoted) endRow();
  return { rows, lines, unclosedQuote: quoted };
}

export function parseCsv(text: string): string[][] {
  return parseCsvLines(text).rows;
}

export interface CsvReadResult { records: RawRecord[]; fileError: FileError | null; missingColumns: string[] }

type Column = (typeof CSV_COLUMNS)[number];

/** 머리글(대소문자·앞뒤 공백 무시, 열 순서 자유)로 필요한 열을 찾아 원본 행을 만든다. 행 번호는 파일의 실제 줄 번호(머리글 = 보통 1). */
export function readRecords(text: string): CsvReadResult {
  const fail = (fileError: FileError, missingColumns: string[] = []): CsvReadResult => ({ records: [], fileError, missingColumns });
  if (text.length > MAX_UPLOAD_CHARS) return fail('too-large');
  const { rows: table, lines, unclosedQuote } = parseCsvLines(text);
  if (unclosedQuote) return fail('unclosed-quote');
  if (table.length === 0) return fail('empty');
  const header = table[0].map((h) => h.trim().toLowerCase());
  const missing = CSV_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length > 0) return fail('missing-columns', [...missing]);
  const body = table.slice(1);
  if (body.length === 0) return fail('empty');
  if (body.length > MAX_UPLOAD_ROWS) return fail('too-many-rows');
  const at = (cells: string[], col: Column) => (cells[header.indexOf(col)] ?? '').trim();
  const records = body.map((cells, i) => ({
    line: lines[i + 1],
    columnsOk: cells.length === header.length,
    date: at(cells, 'date'),
    contentId: at(cells, 'content_id'),
    channelId: at(cells, 'channel_id'),
    paymentId: at(cells, 'payment_id'),
    amount: at(cells, 'amount'),
    units: at(cells, 'units'),
    buyers: at(cells, 'buyers'),
    cancelAmount: at(cells, 'cancel_amount'),
  }));
  return { records, fileError: null, missingColumns: [] };
}
