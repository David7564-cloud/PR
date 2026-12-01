/**
 * 최소 QR 코드 인코더: 바이트 모드 · 오류 정정 M · 버전 1~5(최대 84바이트).
 * ISO/IEC 18004 의 공개 규칙(Reed-Solomon, 기능 패턴, 지그재그 배치, 마스크 8종, 형식 정보 BCH)을 독립 구현했다.
 * 외부 라이브러리·네트워크 없이 브라우저에서 동작한다.
 */

export interface QrVersionSpec {
  version: number;
  /** 블록당 오류 정정 코드워드 수 */
  ecPerBlock: number;
  blocks: number;
  /** 블록당 데이터 코드워드 수(이 범위의 M 레벨은 블록 크기가 모두 같다) */
  dataPerBlock: number;
  /** 정렬 패턴 중심 좌표 후보 */
  align: readonly number[];
}

/** 오류 정정 M 레벨의 버전 1~5 표. */
export const QR_VERSIONS: readonly QrVersionSpec[] = [
  { version: 1, ecPerBlock: 10, blocks: 1, dataPerBlock: 16, align: [] },
  { version: 2, ecPerBlock: 16, blocks: 1, dataPerBlock: 28, align: [6, 18] },
  { version: 3, ecPerBlock: 26, blocks: 1, dataPerBlock: 44, align: [6, 22] },
  { version: 4, ecPerBlock: 18, blocks: 2, dataPerBlock: 32, align: [6, 26] },
  { version: 5, ecPerBlock: 24, blocks: 2, dataPerBlock: 43, align: [6, 30] },
];

/** 바이트 모드 머리(모드 4비트 + 길이 8비트)를 뺀 버전별 최대 바이트 수. */
export function byteCapacity(spec: QrVersionSpec): number {
  return Math.floor((spec.blocks * spec.dataPerBlock * 8 - 12) / 8);
}
export const MAX_QR_BYTES = byteCapacity(QR_VERSIONS[QR_VERSIONS.length - 1]);

// ── GF(256), 원시 다항식 x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const EXP: number[] = new Array(512).fill(0);
const LOG: number[] = new Array(256).fill(0);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
export function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}
export function gfPow2(n: number): number {
  return EXP[n % 255];
}

/** (x - α^0)(x - α^1)…(x - α^(degree-1)) 의 계수(최고차부터, 첫 값 1). */
export function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

/** 데이터 코드워드에 대한 Reed-Solomon 오류 정정 코드워드(나머지). */
export function rsEncode(data: readonly number[], ecLen: number): number[] {
  const gen = rsGenerator(ecLen);
  const rem: number[] = new Array(ecLen).fill(0);
  for (const d of data) {
    const factor = d ^ rem[0];
    rem.shift();
    rem.push(0);
    if (factor !== 0) for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
  }
  return rem;
}

/** 형식 정보 15비트: M 레벨(00) + 마스크 3비트, BCH(15,5) 후 0x5412 XOR. */
export function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  return ((data << 10) | rem) ^ 0x5412;
}

/** 텍스트 → 버전 선택 + 데이터 코드워드(모드·길이·본문·종료·패딩). */
export function encodeDataCodewords(bytes: readonly number[], spec: QrVersionSpec): number[] {
  const capacityBits = spec.blocks * spec.dataPerBlock * 8;
  const bits: number[] = [];
  const put = (value: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; out.length < capacityBits / 8; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

/** 블록별 오류 정정을 붙이고, 데이터·오류 정정 코드워드를 블록 사이에서 번갈아 섞는다. */
export function interleave(data: readonly number[], spec: QrVersionSpec): number[] {
  const blocks = Array.from({ length: spec.blocks }, (_, b) => data.slice(b * spec.dataPerBlock, (b + 1) * spec.dataPerBlock));
  const ecs = blocks.map((blk) => rsEncode(blk, spec.ecPerBlock));
  const out: number[] = [];
  for (let i = 0; i < spec.dataPerBlock; i++) for (const blk of blocks) out.push(blk[i]);
  for (let i = 0; i < spec.ecPerBlock; i++) for (const ec of ecs) out.push(ec[i]);
  return out;
}

/** 마스크 규칙. x = 열, y = 행. true 면 모듈을 뒤집는다. */
export function maskApplies(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: throw new RangeError(`mask 는 0~7: ${mask}`);
  }
}

export interface QrMatrix {
  version: number;
  mask: number;
  size: number;
  /** modules[y][x], true = 어두운 모듈 */
  modules: boolean[][];
}

interface Grid { size: number; dark: boolean[][]; fn: boolean[][] }

function newGrid(size: number): Grid {
  const make = () => Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  return { size, dark: make(), fn: make() };
}
function setFn(g: Grid, x: number, y: number, dark: boolean): void {
  g.dark[y][x] = dark;
  g.fn[y][x] = true;
}

function drawFunctionPatterns(g: Grid, spec: QrVersionSpec): void {
  const { size } = g;
  // 타이밍 패턴(6행·6열)
  for (let i = 0; i < size; i++) {
    setFn(g, 6, i, i % 2 === 0);
    setFn(g, i, 6, i % 2 === 0);
  }
  // 파인더 패턴 3개 + 분리 띠(밝음)
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        setFn(g, x, y, d !== 2 && d !== 4);
      }
    }
  }
  // 정렬 패턴(파인더와 겹치는 세 모서리 제외)
  const a = spec.align;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < a.length; j++) {
      const corner = (i === 0 && j === 0) || (i === 0 && j === a.length - 1) || (i === a.length - 1 && j === 0);
      if (corner) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) setFn(g, a[i] + dx, a[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }
  // 형식 정보 자리 예약(값은 마스크를 정한 뒤 그린다)
  drawFormat(g, 0);
}

function drawFormat(g: Grid, mask: number): void {
  const { size } = g;
  const bits = formatBits(mask);
  const bit = (i: number) => ((bits >>> i) & 1) === 1;
  // 첫째 사본: 왼쪽 위 파인더 둘레
  for (let i = 0; i <= 5; i++) setFn(g, 8, i, bit(i));
  setFn(g, 8, 7, bit(6));
  setFn(g, 8, 8, bit(7));
  setFn(g, 7, 8, bit(8));
  for (let i = 9; i < 15; i++) setFn(g, 14 - i, 8, bit(i));
  // 둘째 사본: 오른쪽 위(8행) · 왼쪽 아래(8열)
  for (let i = 0; i < 8; i++) setFn(g, size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) setFn(g, 8, size - 15 + i, bit(i));
  // 항상 어두운 모듈
  setFn(g, 8, size - 8, true);
}

function placeData(g: Grid, codewords: readonly number[]): void {
  const { size } = g;
  const total = codewords.length * 8;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // 세로 타이밍 열은 건너뛴다
    const upward = ((right + 1) & 2) === 0;
    for (let v = 0; v < size; v++) {
      const y = upward ? size - 1 - v : v;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (g.fn[y][x]) continue;
        // 남는 칸(나머지 비트)은 밝음(0)
        g.dark[y][x] = i < total && ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }
}

function applyMask(g: Grid, mask: number): void {
  for (let y = 0; y < g.size; y++) {
    for (let x = 0; x < g.size; x++) if (!g.fn[y][x] && maskApplies(mask, x, y)) g.dark[y][x] = !g.dark[y][x];
  }
}

const QUIET_LIGHT = [false, false, false, false];
const FINDER_LIKE = ['10111010000', '00001011101'];

/**
 * 감점 N3: 한 줄에서 1:1:3:1:1 파인더 닮은꼴(어두움 1·밝음 1·어두움 3·밝음 1·어두움 1)의 한쪽에 밝은 모듈 4개가 붙은 수.
 * 심볼 밖은 quiet zone(밝음)이므로 줄 양 끝에 밝은 모듈 4개를 붙여 센다(가장자리에 붙은 패턴도 센다).
 */
export function finderLikeCount(line: readonly boolean[]): number {
  const padded = [...QUIET_LIGHT, ...line, ...QUIET_LIGHT].map((d) => (d ? '1' : '0')).join('');
  let n = 0;
  for (let j = 0; j + 11 <= padded.length; j++) if (FINDER_LIKE.includes(padded.slice(j, j + 11))) n++;
  return n;
}

/** ISO/IEC 18004 의 마스크 감점(N1~N4). 낮을수록 좋다. */
export function penalty(m: readonly (readonly boolean[])[]): number {
  const size = m.length;
  let score = 0;
  const line = (get: (i: number, j: number) => boolean) => {
    for (let i = 0; i < size; i++) {
      let run = 1;
      for (let j = 1; j <= size; j++) {
        if (j < size && get(i, j) === get(i, j - 1)) run++;
        else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      score += 40 * finderLikeCount(Array.from({ length: size }, (_, j) => get(i, j)));
    }
  };
  line((i, j) => m[i][j]);
  line((i, j) => m[j][i]);
  for (let y = 0; y + 1 < size; y++) {
    for (let x = 0; x + 1 < size; x++) {
      const c = m[y][x];
      if (m[y][x + 1] === c && m[y + 1][x] === c && m[y + 1][x + 1] === c) score += 3;
    }
  }
  const dark = m.reduce((n, row) => n + row.filter(Boolean).length, 0);
  const total = size * size;
  score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return score;
}

export interface EncodeOptions {
  /** 마스크를 고정한다(테스트용). 없으면 감점이 가장 낮은 마스크. */
  mask?: number;
  /** 최소 버전(1~5). */
  minVersion?: number;
}

/** 텍스트(UTF-8)를 QR 행렬로 만든다. 84바이트를 넘으면 RangeError. */
export function encodeQr(text: string, opts: EncodeOptions = {}): QrMatrix {
  if (opts.mask !== undefined && !(Number.isInteger(opts.mask) && opts.mask >= 0 && opts.mask <= 7)) {
    throw new RangeError(`mask 는 0~7 정수: ${opts.mask}`);
  }
  const minVersion = opts.minVersion ?? 1;
  if (!(Number.isInteger(minVersion) && minVersion >= 1 && minVersion <= QR_VERSIONS.length)) {
    throw new RangeError(`minVersion 은 1~${QR_VERSIONS.length} 정수: ${minVersion}`);
  }
  const bytes = Array.from(new TextEncoder().encode(text));
  const spec = QR_VERSIONS.find((s) => s.version >= minVersion && byteCapacity(s) >= bytes.length);
  if (!spec) throw new RangeError(`QR 에 담기에는 너무 깁니다: ${bytes.length}바이트 (최대 ${MAX_QR_BYTES})`);
  const size = spec.version * 4 + 17;
  const codewords = interleave(encodeDataCodewords(bytes, spec), spec);
  const build = (mask: number): Grid => {
    const g = newGrid(size);
    drawFunctionPatterns(g, spec);
    placeData(g, codewords);
    applyMask(g, mask);
    drawFormat(g, mask);
    return g;
  };
  let mask = opts.mask;
  if (mask === undefined) {
    let best = Infinity;
    for (let m = 0; m < 8; m++) {
      const p = penalty(build(m).dark);
      if (p < best) {
        best = p;
        mask = m;
      }
    }
  }
  const g = build(mask!);
  return { version: spec.version, mask: mask!, size, modules: g.dark };
}

/** 어두운 모듈을 가로 줄 단위로 묶은 SVG path. 사방 quiet 모듈만큼 여백을 둔다. */
export function qrSvgPath(qr: QrMatrix, quiet = 4): string {
  const parts: string[] = [];
  qr.modules.forEach((row, y) => {
    let x = 0;
    while (x < qr.size) {
      if (!row[x]) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < qr.size && row[x + run]) run++;
      parts.push(`M${x + quiet} ${y + quiet}h${run}v1h-${run}z`);
      x += run;
    }
  });
  return parts.join('');
}
