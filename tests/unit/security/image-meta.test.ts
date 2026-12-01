import { describe, expect, it } from 'vitest';
import { detectImage, jpegHasMetadata, pngMetadataChunks } from '@security/scanner/image-meta';

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
}
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe('PNG', () => {
  it('tEXt 청크를 찾는다', () => {
    const png = Buffer.concat([SIG, chunk('IHDR', Buffer.alloc(13)), chunk('tEXt', Buffer.from('Author\0x')), chunk('IEND', Buffer.alloc(0))]);
    expect(pngMetadataChunks(png)).toEqual(['tEXt']);
  });
  it('메타데이터 없는 PNG 는 빈 배열', () => {
    const png = Buffer.concat([SIG, chunk('IHDR', Buffer.alloc(13)), chunk('IEND', Buffer.alloc(0))]);
    expect(pngMetadataChunks(png)).toEqual([]);
  });
});

describe('JPEG', () => {
  it('APP1(Exif) 마커를 찾는다', () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x04, 0x00, 0x00, 0xff, 0xda]);
    expect(jpegHasMetadata(jpg)).toBe(true);
  });
  it('COM(주석) 마커를 찾는다', () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xfe, 0x00, 0x04, 0x41, 0x42, 0xff, 0xda]);
    expect(jpegHasMetadata(jpg)).toBe(true);
  });
  it('APP0 만 있으면 false', () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xda]);
    expect(jpegHasMetadata(jpg)).toBe(false);
  });
});

describe('detectImage', () => {
  it('확장자가 아니라 시그니처로 판별한다', () => {
    expect(detectImage(Buffer.concat([SIG, Buffer.alloc(4)]))).toBe('png');
    expect(detectImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(detectImage(Buffer.from('plain text'))).toBeNull();
  });
});
