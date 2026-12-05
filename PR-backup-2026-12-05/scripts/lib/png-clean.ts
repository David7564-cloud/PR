const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** 그림과 색을 그리는 데 필요한 청크만 남긴다. 텍스트·EXIF·시각·물리 크기·ICC 프로필(이름 포함)은 버린다. */
const KEEP = new Set(['IHDR', 'PLTE', 'tRNS', 'sRGB', 'gAMA', 'cHRM', 'IDAT', 'IEND']);

interface Chunk { type: string; start: number; end: number }

function chunks(buf: Buffer): Chunk[] {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error('PNG 가 아닙니다');
  const out: Chunk[] = [];
  let off = 8;
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const end = off + 12 + len;
    if (end > buf.length) throw new Error(`PNG 청크가 잘렸습니다: ${type}`);
    out.push({ type, start: off, end });
    off = end;
    if (type === 'IEND') return out;
  }
  throw new Error('PNG 에 IEND 가 없습니다');
}

/** 청크 종류를 순서대로(IEND 까지). */
export function listPngChunks(buf: Buffer): string[] {
  return chunks(buf).map((c) => c.type);
}

/** 메타데이터 청크를 뺀 새 PNG. 남기는 청크는 CRC 까지 원본 그대로 복사한다. */
export function stripPngMetadata(buf: Buffer): Buffer {
  return Buffer.concat([SIG, ...chunks(buf).filter((c) => KEEP.has(c.type)).map((c) => buf.subarray(c.start, c.end))]);
}
