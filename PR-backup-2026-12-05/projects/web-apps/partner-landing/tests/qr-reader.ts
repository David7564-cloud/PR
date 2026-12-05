/**
 * 테스트 전용 QR 판독기. 인코더(qr.ts)와 코드를 공유하지 않고 표준 규칙만으로 다시 작성했다.
 * 형식 정보 BCH 검사 → 마스크 해제 → 지그재그 판독 → 블록 분리 → Reed-Solomon 신드롬 0 확인 → 바이트 모드 해석.
 * 인코더의 배치·마스크·오류 정정 중 하나라도 틀리면 신드롬이 0 이 되지 않아 실패한다.
 */

const SPEC: Record<number, { ec: number; blocks: number; data: number; align: number[] }> = {
  1: { ec: 10, blocks: 1, data: 16, align: [] },
  2: { ec: 16, blocks: 1, data: 28, align: [6, 18] },
  3: { ec: 26, blocks: 1, data: 44, align: [6, 22] },
  4: { ec: 18, blocks: 2, data: 32, align: [6, 26] },
  5: { ec: 24, blocks: 2, data: 43, align: [6, 30] },
};

/** GF(256) 곱셈(시프트·XOR, 0x11d). 인코더의 로그표와 다른 방식. */
function gmul(a: number, b: number): number {
  let r = 0;
  while (b > 0) {
    if (b & 1) r ^= a;
    a <<= 1;
    if (a & 0x100) a ^= 0x11d;
    b >>= 1;
  }
  return r;
}
function gpow(a: number, n: number): number {
  let r = 1;
  for (let i = 0; i < n; i++) r = gmul(r, a);
  return r;
}

function bch15(data5: number): number {
  let v = data5 << 10;
  const g = 0b10100110111;
  for (let shift = 4; shift >= 0; shift--) if (v & (1 << (shift + 10))) v ^= g << shift;
  return (data5 << 10) | v;
}

function unmaskBit(mask: number, row: number, col: number): boolean {
  const i = row;
  const j = col;
  return [
    (i + j) % 2 === 0,
    i % 2 === 0,
    j % 3 === 0,
    (i + j) % 3 === 0,
    (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
    ((i * j) % 2) + ((i * j) % 3) === 0,
    (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
    (((i * j) % 3) + ((i + j) % 2)) % 2 === 0,
  ][mask];
}

export interface ReadResult { version: number; ecLevelBits: number; mask: number; text: string }

export function readQr(m: readonly (readonly boolean[])[]): ReadResult {
  const size = m.length;
  const version = (size - 17) / 4;
  const spec = SPEC[version];
  if (!spec) throw new Error(`지원하지 않는 크기: ${size}`);
  const at = (col: number, row: number) => m[row][col];

  // 형식 정보: 두 사본을 읽어 같은지, BCH 코드표에 있는지 확인
  const first: [number, number][] = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const second: [number, number][] = [
    ...Array.from({ length: 8 }, (_, i) => [size - 1 - i, 8] as [number, number]),
    ...Array.from({ length: 7 }, (_, k) => [8, size - 7 + k] as [number, number]),
  ];
  const word = (pos: [number, number][]) => pos.reduce((acc, [c, r], i) => acc | ((at(c, r) ? 1 : 0) << i), 0);
  const f1 = word(first);
  if (f1 !== word(second)) throw new Error('형식 정보 두 사본이 다름');
  const raw = f1 ^ 0x5412;
  const data5 = raw >> 10;
  if (bch15(data5) !== raw) throw new Error('형식 정보 BCH 불일치');
  const ecLevelBits = data5 >> 3;
  const mask = data5 & 7;
  if (!at(8, size - 8)) throw new Error('고정 어두운 모듈 없음');

  const centers = spec.align;
  checkPatterns(at, size, centers);
  const isFunction = (c: number, r: number): boolean => {
    if (r === 6 || c === 6) return true;
    if (c < 9 && r < 9) return true;
    if (c >= size - 8 && r < 9) return true;
    if (c < 9 && r >= size - 8) return true;
    for (const ac of centers) {
      for (const ar of centers) {
        const overlapsFinder = (ac < 9 && ar < 9) || (ac > size - 9 && ar < 9) || (ac < 9 && ar > size - 9);
        if (!overlapsFinder && Math.abs(c - ac) <= 2 && Math.abs(r - ar) <= 2) return true;
      }
    }
    return false;
  };

  const bits: number[] = [];
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < size; k++) {
      const r = upward ? size - 1 - k : k;
      for (const c of [right, right - 1]) {
        if (isFunction(c, r)) continue;
        bits.push(at(c, r) !== unmaskBit(mask, r, c) ? 1 : 0);
      }
    }
    upward = !upward;
  }

  const totalCw = spec.blocks * (spec.data + spec.ec);
  const cws: number[] = [];
  for (let i = 0; i < totalCw; i++) cws.push(bits.slice(i * 8, i * 8 + 8).reduce((a, b) => (a << 1) | b, 0));

  const blocks: number[][] = Array.from({ length: spec.blocks }, () => []);
  let k = 0;
  for (let i = 0; i < spec.data; i++) for (let b = 0; b < spec.blocks; b++) blocks[b].push(cws[k++]);
  for (let i = 0; i < spec.ec; i++) for (let b = 0; b < spec.blocks; b++) blocks[b].push(cws[k++]);

  for (const block of blocks) {
    const n = block.length;
    for (let i = 0; i < spec.ec; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) s ^= gmul(block[j], gpow(2, (i * (n - 1 - j)) % 255));
      if (s !== 0) throw new Error(`Reed-Solomon 신드롬이 0 이 아님 (i=${i})`);
    }
  }

  const dataBits = blocks
    .flatMap((b) => b.slice(0, spec.data))
    .flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1));
  const take = (from: number, len: number) => dataBits.slice(from, from + len).reduce((a, b) => (a << 1) | b, 0);
  if (take(0, 4) !== 0b0100) throw new Error('바이트 모드가 아님');
  const count = take(4, 8);
  const bytes = Uint8Array.from({ length: count }, (_, i) => take(12 + i * 8, 8));
  return { version, ecLevelBits, mask, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
}

/**
 * 기능 패턴의 모듈 값 확인: 파인더(7×7 동심 사각형) + 밝은 분리 띠, 타이밍(교대), 정렬(5×5 동심 사각형).
 * 카메라 판독기는 이 패턴으로 위치를 잡으므로, 데이터가 맞아도 패턴이 틀리면 실기기에서 읽히지 않는다.
 */
function checkPatterns(at: (col: number, row: number) => boolean, size: number, centers: readonly number[]): void {
  const ring = (dc: number, dr: number) => Math.max(Math.abs(dc), Math.abs(dr));
  const corners: [number, number][] = [[0, 0], [size - 7, 0], [0, size - 7]];
  for (const [c0, r0] of corners) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const c = c0 + dc;
        const r = r0 + dr;
        if (c < 0 || r < 0 || c >= size || r >= size) continue;
        const outside = dc === -1 || dr === -1 || dc === 7 || dr === 7;
        const d = ring(dc - 3, dr - 3);
        const want = outside ? false : d !== 2;
        if (at(c, r) !== want) throw new Error(`파인더 패턴 불일치 (${c},${r})`);
      }
    }
  }
  for (let k = 8; k < size - 8; k++) {
    if (at(k, 6) !== (k % 2 === 0) || at(6, k) !== (k % 2 === 0)) throw new Error(`타이밍 패턴 불일치 (${k})`);
  }
  for (const ac of centers) {
    for (const ar of centers) {
      const nearFinder = (ac < 9 && ar < 9) || (ac > size - 9 && ar < 9) || (ac < 9 && ar > size - 9);
      if (nearFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          if (at(ac + dc, ar + dr) !== (ring(dc, dr) !== 1)) throw new Error(`정렬 패턴 불일치 (${ac + dc},${ar + dr})`);
        }
      }
    }
  }
}
