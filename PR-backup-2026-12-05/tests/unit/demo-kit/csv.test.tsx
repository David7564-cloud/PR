// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { csvCell, downloadCsv, toCsv } from '@shared/demo-kit/csv';

describe('toCsv', () => {
  it('헤더·따옴표·줄바꿈·CRLF', () => {
    const rows = [
      { a: 'x,y', b: 'say "hi"' },
      { a: 'line\nbreak', b: null },
    ];
    const csv = toCsv(rows, [
      { header: 'a', value: (r) => r.a },
      { header: 'b', value: (r) => r.b },
    ]);
    expect(csv).toBe('a,b\r\n"x,y","say ""hi"""\r\n"line\nbreak",\r\n');
  });
});

describe('csvCell', () => {
  it('문자열의 수식 시작 문자에만 접두어를 붙인다', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+x')).toBe("'+x");
    expect(csvCell('-x')).toBe("'-x");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(12)).toBe('12');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(null)).toBe('');
  });
  it('앞 공백·전각 수식 문자·탭도 막고, 문자열 "-5" 는 접두어가 붙는다(숫자 -5 는 그대로)', () => {
    expect(csvCell(' =1')).toBe("' =1");
    expect(csvCell(' +1')).toBe("' +1");
    expect(csvCell('＝1')).toBe("'＝1");
    expect(csvCell('＋1')).toBe("'＋1");
    expect(csvCell('－1')).toBe("'－1");
    expect(csvCell('＠x')).toBe("'＠x");
    expect(csvCell('	x')).toBe("'	x");
    expect(csvCell('-5')).toBe("'-5");
    expect(csvCell('a=b')).toBe('a=b');
  });
});

describe('downloadCsv', () => {
  it('BOM 을 붙인 blob 을 a[download] 로 내려받고 링크를 지운다', () => {
    const blobs: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn((b: Blob) => {
        blobs.push(b);
        return 'blob:test';
      }),
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    let downloaded = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloaded = this.download;
    });
    downloadCsv('x.csv', 'a\r\n');
    expect(click).toHaveBeenCalledTimes(1);
    expect(downloaded).toBe('x.csv');
    expect(blobs).toHaveLength(1);
    expect(blobs[0].size).toBe(6); // BOM(3바이트) + 'a\r\n'(3바이트)
    expect(blobs[0].type).toBe('text/csv;charset=utf-8');
    expect(document.querySelector('a[download]')).toBeNull();
    click.mockRestore();
  });
  it('blob URL 은 바로 지우지 않고 넉넉히(40초) 기다린 뒤 지운다(느린 환경에서 다운로드가 시작되기 전에 지워지지 않게)', () => {
    vi.useFakeTimers();
    try {
      Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:slow') });
      const revoke = vi.fn();
      Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      downloadCsv('x.csv', 'a\r\n');
      vi.advanceTimersByTime(5_000);
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(35_000);
      expect(revoke).toHaveBeenCalledWith('blob:slow');
      click.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });
});
