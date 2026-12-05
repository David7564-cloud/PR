const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_META = new Set(['tEXt', 'iTXt', 'zTXt', 'eXIf']);

/** 확장자가 아니라 시그니처(매직 바이트)로 이미지 형식을 판별한다. */
export function detectImage(buf: Buffer): 'png' | 'jpeg' | null {
  if (buf.length >= 8 && PNG_SIG.every((b, i) => buf[i] === b)) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  return null;
}

export function pngMetadataChunks(buf: Buffer): string[] {
  if (buf.length < 8 || PNG_SIG.some((b, i) => buf[i] !== b)) return [];
  const found: string[] = [];
  let offset = 8;
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    if (PNG_META.has(type)) found.push(type);
    if (type === 'IEND') break;
    offset += 12 + len;
  }
  return found;
}

export function jpegHasMetadata(buf: Buffer): boolean {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return false;
  let offset = 2;
  while (offset + 4 <= buf.length && buf[offset] === 0xff) {
    const marker = buf[offset + 1];
    if (marker === 0xda) break; // SOS: 이후는 이미지 데이터
    // APP1(Exif/XMP), APP13(IPTC), COM(주석)
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) return true;
    offset += 2 + buf.readUInt16BE(offset + 2);
  }
  return false;
}
