import { useId, useMemo } from 'react';
import { REVOKE_AFTER_MS } from '@shared/demo-kit/csv';
import { encodeQr, qrSvgPath } from '../qr';

/** 사방 여백(quiet zone) 모듈 수. */
const QUIET = 4;
/** QR 은 테마와 무관하게 흰 바탕·검은 모듈로 그린다(카메라 인식 대비). */
const LIGHT = '#ffffff';
const DARK = '#000000';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 내려받기용 독립 SVG 문서(제목 + 담긴 링크 설명). */
export function qrSvgDocument(value: string, title: string, desc?: string): string {
  const qr = encodeQr(value);
  const dim = qr.size + QUIET * 2;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${dim * 8}" height="${dim * 8}" shape-rendering="crispEdges">`,
    `<title>${esc(title)}</title>`,
    desc ? `<desc>${esc(desc)}</desc>` : '',
    `<rect width="${dim}" height="${dim}" fill="${LIGHT}"/>`,
    `<path d="${qrSvgPath(qr, QUIET)}" fill="${DARK}"/>`,
    '</svg>',
  ].join('');
}

/** 브라우저에서 SVG 파일을 내려받는다(blob URL, 외부 전송 없음). URL 은 키트 CSV 와 같이 넉넉히 기다린 뒤 해제. */
export function downloadSvg(filename: string, svg: string): void {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

export interface QrCodeProps {
  value: string;
  /** 접근 이름(무엇의 QR 인지). */
  label: string;
  /** 접근 설명(대체 텍스트로 담긴 링크). */
  desc?: string;
  size?: number;
}

/** 인라인 SVG QR 코드. 이미지 파일·외부 요청 없이 DOM 에 바로 그린다(CSP img-src 무관). */
export function QrCode({ value, label, desc, size = 192 }: QrCodeProps) {
  const id = useId();
  const qr = useMemo(() => encodeQr(value), [value]);
  const dim = qr.size + QUIET * 2;
  return (
    <svg
      className="pl-qr"
      viewBox={`0 0 ${dim} ${dim}`}
      width={size}
      height={size}
      role="img"
      aria-labelledby={`${id}-t`}
      aria-describedby={desc ? `${id}-d` : undefined}
      shapeRendering="crispEdges"
      data-testid="pl-qr"
      data-version={qr.version}
    >
      <title id={`${id}-t`}>{label}</title>
      {desc && <desc id={`${id}-d`}>{desc}</desc>}
      <rect width={dim} height={dim} fill={LIGHT} />
      <path d={qrSvgPath(qr, QUIET)} fill={DARK} />
    </svg>
  );
}
