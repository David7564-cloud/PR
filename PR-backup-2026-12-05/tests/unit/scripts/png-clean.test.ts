import { describe, expect, it } from 'vitest';
import { pngMetadataChunks } from '@security/scanner/image-meta';
import { listPngChunks, stripPngMetadata } from '../../../scripts/lib/png-clean';

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function chunk(type: string, data = Buffer.from('x')): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]); // CRC 는 검사하지 않으므로 0
}
const png = (...types: string[]) => Buffer.concat([SIG, ...types.map((t) => chunk(t))]);

describe('stripPngMetadata', () => {
  it('텍스트·EXIF·시각·물리 크기·ICC 청크를 지우고 이미지·색 청크는 순서대로 남긴다', () => {
    const src = png('IHDR', 'tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME', 'pHYs', 'iCCP', 'sRGB', 'gAMA', 'IDAT', 'IDAT', 'IEND');
    expect(pngMetadataChunks(src)).toEqual(['tEXt', 'iTXt', 'zTXt', 'eXIf']);
    const out = stripPngMetadata(src);
    expect(pngMetadataChunks(out)).toEqual([]);
    expect(listPngChunks(out)).toEqual(['IHDR', 'sRGB', 'gAMA', 'IDAT', 'IDAT', 'IEND']);
  });
  it('이미 깨끗한 PNG 는 바이트가 같다', () => {
    const src = png('IHDR', 'IDAT', 'IEND');
    expect(stripPngMetadata(src).equals(src)).toBe(true);
  });
  it('IEND 뒤에 붙은 데이터는 버린다', () => {
    const src = Buffer.concat([png('IHDR', 'IDAT', 'IEND'), Buffer.from('trailing')]);
    expect(stripPngMetadata(src).equals(png('IHDR', 'IDAT', 'IEND'))).toBe(true);
  });
  it('PNG 가 아니거나 잘렸거나 IEND 가 없으면 던진다', () => {
    expect(() => stripPngMetadata(Buffer.from('not a png'))).toThrow('PNG 가 아닙니다');
    const cut = png('IHDR', 'IDAT', 'IEND');
    expect(() => stripPngMetadata(cut.subarray(0, cut.length - 6))).toThrow();
    expect(() => stripPngMetadata(png('IHDR', 'IDAT'))).toThrow('IEND');
  });
});
