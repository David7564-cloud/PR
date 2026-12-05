import { describe, expect, it } from 'vitest';
import {
  byteCapacity,
  encodeDataCodewords,
  encodeQr,
  formatBits,
  MAX_QR_BYTES,
  finderLikeCount,
  penalty,
  QR_VERSIONS,
  qrSvgPath,
  rsEncode,
  type QrMatrix,
} from '../qr';
import { readQr } from './qr-reader';

describe('Reed-Solomon · 형식 정보 (공개 표준 예제 값)', () => {
  it('버전 1-M 예제 데이터 16개 → 오류 정정 10개', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(rsEncode(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });
  it('M 레벨 마스크 0~7 의 형식 정보 15비트', () => {
    expect(Array.from({ length: 8 }, (_, m) => formatBits(m).toString(2).padStart(15, '0'))).toEqual([
      '101010000010010',
      '101000100100101',
      '101111001111100',
      '101101101001011',
      '100010111111001',
      '100000011001110',
      '100111110010111',
      '100101010100000',
    ]);
  });
  it('버전별 바이트 용량 14·26·42·62·84', () => {
    expect(QR_VERSIONS.map(byteCapacity)).toEqual([14, 26, 42, 62, 84]);
    expect(MAX_QR_BYTES).toBe(84);
  });
  it('데이터 코드워드: 모드·길이·본문·종료·패딩(0xEC, 0x11)', () => {
    const cw = encodeDataCodewords([0x41, 0x42], QR_VERSIONS[0]);
    expect(cw.slice(0, 6)).toEqual([0x40, 0x24, 0x14, 0x20, 0xec, 0x11]);
    expect(cw).toHaveLength(16);
  });
});

describe('encodeQr', () => {
  const PAYLOAD = '#/demo/partner-landing?ref=demo-manager-a-01&hl=ko';
  it('추천 링크(50바이트)는 버전 4, 33×33', () => {
    const qr = encodeQr(PAYLOAD);
    expect(qr.version).toBe(4);
    expect(qr.size).toBe(33);
    expect(qr.modules).toHaveLength(33);
    expect(qr.modules.every((row) => row.length === 33)).toBe(true);
  });
  it('파인더·타이밍·고정 어두운 모듈', () => {
    const { modules: m, size } = encodeQr(PAYLOAD);
    const finder = (x0: number, y0: number) =>
      Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => (m[y0 + y][x0 + x] ? '1' : '0')).join(''));
    const expected = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
    expect(finder(0, 0)).toEqual(expected);
    expect(finder(size - 7, 0)).toEqual(expected);
    expect(finder(0, size - 7)).toEqual(expected);
    for (let i = 8; i < size - 8; i++) {
      expect(m[6][i]).toBe(i % 2 === 0);
      expect(m[i][6]).toBe(i % 2 === 0);
    }
    expect(m[size - 8][8]).toBe(true);
  });
  it('버전 1~5 × 마스크 0~7 모두 독립 판독기로 되읽힌다(신드롬 0, 같은 글)', () => {
    const lengths = [1, 14, 15, 26, 27, 42, 43, 62, 63, 84];
    for (const n of lengths) {
      const text = 'abcdefghijklmnopqrstuvwxyz0123456789'.repeat(3).slice(0, n);
      for (let mask = 0; mask < 8; mask++) {
        const qr = encodeQr(text, { mask });
        const read = readQr(qr.modules);
        expect(read, `${n}바이트 mask ${mask}`).toEqual({ version: qr.version, ecLevelBits: 0, mask, text });
      }
    }
  });
  it('UTF-8 한글·일본어·중국어도 바이트 모드로 담긴다', () => {
    const text = '가상 파트너 · デモ · 演示';
    expect(readQr(encodeQr(text).modules).text).toBe(text);
  });
  it('마스크를 고르지 않으면 감점이 가장 낮은 마스크', () => {
    const scores = Array.from({ length: 8 }, (_, m) => penalty(encodeQr(PAYLOAD, { mask: m }).modules));
    expect(encodeQr(PAYLOAD).mask).toBe(scores.indexOf(Math.min(...scores)));
  });
  it('같은 입력 → 같은 행렬', () => {
    expect(encodeQr(PAYLOAD)).toEqual(encodeQr(PAYLOAD));
  });
  it('84바이트를 넘으면 RangeError, minVersion 은 더 큰 버전을 강제', () => {
    expect(() => encodeQr('x'.repeat(85))).toThrow(RangeError);
    expect(encodeQr('x', { minVersion: 3 }).version).toBe(3);
  });
});

describe('qrSvgPath', () => {
  it('가로로 이어진 어두운 모듈을 한 사각형으로 묶고 여백만큼 민다', () => {
    const qr: QrMatrix = { version: 1, mask: 0, size: 3, modules: [[true, true, false], [false, false, false], [false, true, true]] };
    expect(qrSvgPath(qr, 1)).toBe('M1 1h2v1h-2zM2 3h2v1h-2z');
  });
});

describe('용량 경계·마스크 선택·판독기 검증(추가)', () => {
  it('버전 1~5 용량 경계에서 버전이 바뀐다(14·26·42·62·84 바이트)', () => {
    const cases: [number, number][] = [[1, 1], [14, 1], [15, 2], [26, 2], [27, 3], [42, 3], [43, 4], [62, 4], [63, 5], [84, 5]];
    for (const [n, version] of cases) {
      const qr = encodeQr('x'.repeat(n));
      expect(qr.version, `${n}바이트`).toBe(version);
      expect(qr.size).toBe(version * 4 + 17);
      expect(readQr(qr.modules).text).toBe('x'.repeat(n));
    }
  });
  it('UTF-8 바이트 수로 용량을 센다: 한글 28자(84바이트)는 버전 5, 29자(87바이트)는 RangeError', () => {
    const ok = '가'.repeat(28);
    const qr = encodeQr(ok);
    expect(qr.version).toBe(5);
    expect(readQr(qr.modules).text).toBe(ok);
    expect(() => encodeQr('가'.repeat(29))).toThrow(RangeError);
    expect(() => encodeQr('')).not.toThrow();
  });
  it('자동 선택 마스크는 언제나 감점 최소이고, 여러 입력에서 마스크 8종이 모두 선택된다', () => {
    const chosen = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const text = `#/demo/partner-landing?ref=owner-${i.toString(36)}-${String(i % 97).padStart(2, '0')}&hl=${['ko', 'en', 'ja', 'zh'][i % 4]}`.slice(0, 20 + (i % 64));
      const qr = encodeQr(text);
      const scores = Array.from({ length: 8 }, (_, m) => penalty(encodeQr(text, { mask: m }).modules));
      expect(qr.mask, text).toBe(scores.indexOf(Math.min(...scores)));
      expect(readQr(qr.modules)).toEqual({ version: qr.version, ecLevelBits: 0, mask: qr.mask, text });
      chosen.add(qr.mask);
    }
    // 위 링크 형태만으로는 마스크 5 가 드물게 고르므로, 마스크마다 감점 최소가 되는 고정 입력으로 8종을 모두 확인한다.
    const PER_MASK = [
      'p1im3oepnz-by1r7pman2yqp9?f4ir/6szqjhby',
      'alwiuzazyv8=c5u319&-okj',
      '2nvooz/=4r7.b/t-8q//w06=hdylhh2m6auhv.peey12vdhqpo-xr#j?p5abc#5tl?=r9b',
      'tsp0b-3-ky/x2kb?xhg10/cz30-p5/rcadezb3h=0jz.346io24i&ksby.p7oua&nd',
      '.5xto&z',
      '5cgtbthdkh7tbeuc5wt-/6rfqa2=uhr&cjjya&uej/ht-ii7kq.x?#v=6p/q5s-.27t21',
      'l?k=9wl?zke&gz3p4kh/dj?7.noife48wbt709/o886k-6mvz0dcgpdfpos.kpwmg#ybm?',
      'ko5qf1f5/slyi2=w66fgge#oubk8/',
    ];
    PER_MASK.forEach((text, mask) => {
      const qr = encodeQr(text);
      const scores = Array.from({ length: 8 }, (_, m) => penalty(encodeQr(text, { mask: m }).modules));
      expect(qr.mask, text).toBe(mask);
      expect(scores.indexOf(Math.min(...scores))).toBe(mask);
      expect(readQr(qr.modules).text).toBe(text);
      chosen.add(qr.mask);
    });
    expect([...chosen].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it('판독기는 손상을 잡아낸다: 데이터 모듈·형식 정보·파인더를 하나 뒤집으면 실패', () => {
    const base = encodeQr('#/demo/partner-landing?ref=demo-manager-a-01&hl=ko', { mask: 3 });
    const flipped = (c: number, r: number) => base.modules.map((row, y) => row.map((v, x) => (x === c && y === r ? !v : v)));
    expect(() => readQr(base.modules)).not.toThrow();
    // 오른쪽 아래 모서리는 항상 데이터 영역
    expect(() => readQr(flipped(base.size - 1, base.size - 1))).toThrow();
    // 형식 정보 첫째 사본의 한 비트
    expect(() => readQr(flipped(8, 2))).toThrow();
    // 왼쪽 위 파인더 중심
    expect(() => readQr(flipped(3, 3))).toThrow();
  });
  it('잘못된 옵션은 RangeError(마스크 0~7 정수, 최소 버전 1~5 정수)', () => {
    expect(() => encodeQr('x', { mask: 8 })).toThrow(RangeError);
    expect(() => encodeQr('x', { mask: -1 })).toThrow(RangeError);
    expect(() => encodeQr('x', { mask: 1.5 })).toThrow(RangeError);
    expect(() => encodeQr('x', { minVersion: 6 })).toThrow(RangeError);
    expect(() => encodeQr('x', { minVersion: 0 })).toThrow(RangeError);
  });
});

describe('감점 N3: 심볼 밖은 밝음(추가)', () => {
  const row = (s: string) => [...s].map((c) => c === '1');
  it('가장자리에 붙은 1:1:3:1:1 패턴도 바깥 여백(밝음)을 4모듈로 보고 센다', () => {
    // 안쪽: 밝은 4모듈 + 패턴 → 1건(뒤쪽 바깥 여백까지 보면 패턴 + 밝은 4모듈도 1건)
    expect(finderLikeCount(row('00001011101'))).toBe(2);
    // 끝에 붙은 패턴, 앞은 어두움: 바깥 여백이 뒤쪽 밝은 4모듈이 된다
    expect(finderLikeCount(row('11111011101'))).toBe(1);
    // 시작에 붙은 패턴, 뒤는 어두움: 바깥 여백이 앞쪽 밝은 4모듈이 된다
    expect(finderLikeCount(row('10111011111'))).toBe(1);
    expect(finderLikeCount(row('11111111111'))).toBe(0);
    expect(finderLikeCount(row('10111001111'))).toBe(0);
  });
});
